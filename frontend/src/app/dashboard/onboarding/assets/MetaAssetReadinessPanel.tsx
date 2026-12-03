"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@clerk/nextjs";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000";

type ReadinessStatus =
  | "ready"
  | "action_required"
  | "not_eligible"
  | "permission_missing"
  | "not_selected"
  | "no_assets"
  | "partial"
  | "unable_to_verify";

type PermissionState = "granted" | "declined" | "expired" | "not_granted" | "unknown";

interface MetaPermission {
  name: string;
  label: string;
  state: PermissionState;
  purpose: string;
}

interface MetaBusinessPortfolio {
  id: string;
  name: string;
  verificationStatus: string | null;
  permittedRoles: string[];
}

interface MetaPage {
  id: string;
  name: string;
  category: string | null;
  source: string[];
  tasks: string[];
  canAdvertise: boolean | null;
  adAccountAssociation: "not_checked";
}

interface MetaInstagramAccount {
  id: string;
  username: string | null;
  name: string | null;
  source: string[];
  businessId: string | null;
}

interface MetaPixel {
  id: string;
  name: string;
  businessId: string;
  businessName: string;
  selectedAdAccountAssociation: "not_checked";
}

interface MetaAssetGroup<T> {
  status: ReadinessStatus;
  items: T[];
  message: string;
}

interface MetaDiscoveryResponse {
  success: true;
  apiVersion: string;
  checkedAt: string;
  permissions: MetaPermission[];
  selectedAdAccount: null | {
    id: string;
    name: string;
    providerStatusCode: number | null;
    providerStatusLabel: string;
    readiness: ReadinessStatus;
    message: string;
    linkedInstagramAccounts: Array<{ id: string; username: string | null }>;
    userAccess: {
      status: ReadinessStatus;
      label: string;
      tasks: string[] | null;
      canManage: boolean | null;
      canAdvertise: boolean | null;
      canAnalyze: boolean | null;
      message: string;
    };
    business: { id: string; name: string | null } | null;
  };
  businessPortfolios: MetaAssetGroup<MetaBusinessPortfolio>;
  pages: MetaAssetGroup<MetaPage>;
  instagramAccounts: MetaAssetGroup<MetaInstagramAccount>;
  pixels: MetaAssetGroup<MetaPixel>;
  warnings: string[];
  readOnly: true;
}

const STATUS_LABELS: Record<ReadinessStatus, string> = {
  ready: "Ready",
  action_required: "Action required",
  not_eligible: "Not eligible",
  permission_missing: "Permission missing",
  not_selected: "Not selected",
  no_assets: "No assets found",
  partial: "Partially checked",
  unable_to_verify: "Unable to verify",
};

function StatusPill({ status }: { status: ReadinessStatus | PermissionState }) {
  const label = status in STATUS_LABELS
    ? STATUS_LABELS[status as ReadinessStatus]
    : status === "granted"
      ? "Granted"
      : status === "declined"
        ? "Declined"
        : status === "expired"
          ? "Expired"
          : status === "unknown"
            ? "Unknown"
            : "Not granted";

  const color = status === "ready" || status === "granted"
    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
    : status === "action_required" || status === "partial" || status === "expired"
      ? "border-amber-200 bg-amber-50 text-amber-800"
      : status === "permission_missing" || status === "declined" || status === "not_granted"
        ? "border-rose-200 bg-rose-50 text-rose-700"
        : "border-slate-200 bg-slate-100 text-slate-600";

  return (
    <span className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide ${color}`}>
      {label}
    </span>
  );
}

function AssetGroup<T>({
  title,
  group,
  renderItem,
  setupGuidance,
}: {
  title: string;
  group: MetaAssetGroup<T>;
  renderItem: (item: T) => ReactNode;
  setupGuidance?: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <StatusPill status={group.status} />
      </div>
      <p className="mt-2 text-xs leading-5 text-slate-600">{group.message}</p>
      {group.items.length > 0 && (
        <div className="mt-3 space-y-2">
          {group.items.map((item, index) => (
            <div key={index} className="rounded-lg bg-slate-50 px-3 py-3">
              {renderItem(item)}
            </div>
          ))}
        </div>
      )}
      {setupGuidance && (
        <div className="mt-3 border-t border-slate-100 pt-3">
          {setupGuidance}
        </div>
      )}
    </section>
  );
}

function PermissionName({ permission }: { permission: MetaPermission }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-100 px-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-slate-900">{permission.label}</p>
        <p className="mt-1 text-[11px] leading-5 text-slate-500">{permission.purpose}</p>
        <p className="mt-1 font-mono text-[10px] text-slate-400">{permission.name}</p>
      </div>
      <StatusPill status={permission.state} />
    </div>
  );
}

export default function MetaAssetReadinessPanel({
  enabled,
  showSetupGuides = false,
}: {
  enabled: boolean;
  showSetupGuides?: boolean;
}) {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [result, setResult] = useState<MetaDiscoveryResponse | null>(null);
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

      const response = await fetch(`${API_BASE_URL}/api/auth/meta-assets/discovery`, {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({})) as Partial<MetaDiscoveryResponse> & { message?: string };

      if (!response.ok || payload.success !== true) {
        throw new Error(payload.message || `Meta asset discovery failed (HTTP ${response.status}).`);
      }

      setResult(payload as MetaDiscoveryResponse);
      setLastChecked(new Date(payload.checkedAt || Date.now()).toLocaleString());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Meta asset discovery failed.");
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
    <section className={showSetupGuides ? "mt-5 border-t border-slate-200 pt-5" : "mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-600">Meta provider access</p>
          <h2 className="mt-1 text-lg font-bold text-slate-950">Business assets and permissions</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-500">
            AdSyntra checks the permissions and Meta assets visible to the connected identity. This is a read-only check; it does not claim, create or link assets.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={isLoading || !isSignedIn || !enabled}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isLoading ? "Checking…" : "Refresh Meta checks"}
        </button>
      </div>

      {error && (
        <div role="alert" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          {error}
          <p className="mt-1 text-xs leading-5 text-amber-800">
            Connect or reconnect Meta Ads in Account Connections if the access token is unavailable. If a permission is missing, update the Meta Login for Business configuration and complete Meta's required app review before reconnecting.
          </p>
        </div>
      )}

      {isLoading && !result && !error && (
        <p className="mt-4 text-sm text-slate-500">Checking Meta permissions and accessible business assets…</p>
      )}

      {result && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
            <span>Graph API {result.apiVersion}</span>
            {lastChecked && <span>Checked {lastChecked}</span>}
            <span>{result.readOnly ? "Read-only check" : "Provider state check"}</span>
          </div>

          <div className="mt-5 rounded-xl border border-slate-200 p-4">
            <h3 className="text-sm font-semibold text-slate-900">Granted Meta permissions</h3>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              These are permissions returned for the connected Meta user, not merely permissions requested in the app configuration.
            </p>
            <div className="mt-3 grid gap-2 md:grid-cols-2">
              {result.permissions.map((permission) => (
                <PermissionName key={permission.name} permission={permission} />
              ))}
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">Selected Meta ad account</h3>
              {result.selectedAdAccount && <StatusPill status={result.selectedAdAccount.readiness} />}
            </div>
            {!result.selectedAdAccount ? (
              <p className="mt-2 text-xs leading-5 text-slate-500">No Meta ad account is currently selected. Select one in Account Connections to validate its live status.</p>
            ) : (
              <>
                <p className="mt-2 text-sm font-semibold text-slate-900">{result.selectedAdAccount.name}</p>
                <p className="mt-1 font-mono text-[11px] text-slate-500">{result.selectedAdAccount.id}</p>
                <p className="mt-2 text-xs leading-5 text-slate-600">Provider status: {result.selectedAdAccount.providerStatusLabel}. {result.selectedAdAccount.message}</p>
                <div className="mt-3 rounded-lg border border-slate-200 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-900">Connected identity access</p>
                    <StatusPill status={result.selectedAdAccount.userAccess.status} />
                  </div>
                  <p className="mt-2 text-xs font-semibold text-slate-800">{result.selectedAdAccount.userAccess.label}</p>
                  <p className="mt-1 text-[11px] leading-5 text-slate-600">Tasks: {result.selectedAdAccount.userAccess.tasks?.join(", ") || "Not returned"}</p>
                  <p className="mt-1 text-[11px] leading-5 text-slate-600">{result.selectedAdAccount.userAccess.message}</p>
                </div>
                {result.selectedAdAccount.business && (
                  <p className="mt-1 text-xs text-slate-500">Business: {result.selectedAdAccount.business.name || result.selectedAdAccount.business.id}</p>
                )}
                {result.selectedAdAccount.linkedInstagramAccounts.length > 0 && (
                  <p className="mt-2 text-xs text-slate-600">
                    Linked Instagram identities: {result.selectedAdAccount.linkedInstagramAccounts.map((item) => item.username ? `@${item.username}` : item.id).join(", ")}
                  </p>
                )}
              </>
            )}
          </div>

          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            <AssetGroup
              title="Meta Business Portfolios"
              group={result.businessPortfolios}
              renderItem={(item) => (
                <>
                  <p className="text-xs font-semibold text-slate-900">{item.name}</p>
                  <p className="mt-1 font-mono text-[10px] text-slate-500">{item.id}</p>
                  <p className="mt-1 text-[11px] text-slate-600">
                    Role: {item.permittedRoles.length ? item.permittedRoles.join(", ") : "Not returned"}
                    {item.verificationStatus ? ` · Verification: ${item.verificationStatus}` : ""}
                  </p>
                </>
              )}
              setupGuidance={showSetupGuides ? (
                <details className="text-xs">
                  <summary className="cursor-pointer font-semibold text-blue-700">How to add a Business Portfolio or fix access</summary>
                  <ol className="mt-2 list-decimal space-y-1 pl-4 leading-5 text-slate-600">
                    <li>Open Meta Business Settings and check whether you already have a suitable portfolio. Reuse it instead of creating a duplicate.</li>
                    <li>If none is available, create a portfolio for your own business in Meta Business Suite and complete the details Meta requests.</li>
                    <li>Give your connected Meta identity Business Admin access, then add or assign the relevant Page and ad account.</li>
                    <li>Return here and refresh Meta checks to verify that the portfolio is visible.</li>
                  </ol>
                  <a href="https://business.facebook.com/settings" target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex font-semibold text-blue-700 underline underline-offset-2">Open Meta Business Settings</a>
                </details>
              ) : undefined}
            />

            <AssetGroup
              title="Facebook Pages"
              group={result.pages}
              renderItem={(item) => (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-900">{item.name}</p>
                    {item.canAdvertise !== null && (
                      <StatusPill status={item.canAdvertise ? "ready" : "action_required"} />
                    )}
                  </div>
                  <p className="mt-1 font-mono text-[10px] text-slate-500">{item.id}</p>
                  <p className="mt-1 text-[11px] text-slate-600">
                    Access: {item.source.join(", ")}. Tasks: {item.tasks.length ? item.tasks.join(", ") : "Not returned"}.
                  </p>
                  {item.canAdvertise === false && <p className="mt-1 text-[11px] text-amber-700">The returned Page tasks do not include ADVERTISE or MANAGE.</p>}
                </>
              )}
              setupGuidance={showSetupGuides ? (
                <details className="text-xs">
                  <summary className="cursor-pointer font-semibold text-blue-700">How to create a Page or grant Page access</summary>
                  <ol className="mt-2 list-decimal space-y-1 pl-4 leading-5 text-slate-600">
                    <li>Use an existing Page when possible. Otherwise create a Page with your business name and category.</li>
                    <li>In Meta Business Settings, add the Page to the correct customer-owned Business Portfolio.</li>
                    <li>Assign the connected identity the Page tasks required by your campaign workflow, such as MANAGE or ADVERTISE.</li>
                    <li>Refresh Meta checks here. Page-to-ad-account compatibility is verified separately before campaign use.</li>
                  </ol>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                    <a href="https://www.facebook.com/pages/create" target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-700 underline underline-offset-2">Create a Facebook Page</a>
                    <a href="https://business.facebook.com/settings" target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-700 underline underline-offset-2">Business Settings</a>
                  </div>
                </details>
              ) : undefined}
            />

            <AssetGroup
              title="Instagram identities"
              group={result.instagramAccounts}
              renderItem={(item) => (
                <>
                  <p className="text-xs font-semibold text-slate-900">{item.username ? `@${item.username}` : item.name || `Instagram ${item.id}`}</p>
                  <p className="mt-1 font-mono text-[10px] text-slate-500">{item.id}</p>
                  <p className="mt-1 text-[11px] text-slate-600">Access: {item.source.join(", ")}</p>
                </>
              )}
              setupGuidance={showSetupGuides ? (
                <details className="text-xs">
                  <summary className="cursor-pointer font-semibold text-blue-700">How to connect an Instagram Business account</summary>
                  <ol className="mt-2 list-decimal space-y-1 pl-4 leading-5 text-slate-600">
                    <li>In Instagram, open Settings and activity → Account type and tools.</li>
                    <li>Switch to a Professional account and choose Business.</li>
                    <li>Connect it to the relevant Facebook Page/Business where your workflow requires that relationship.</li>
                    <li>Ensure your connected Meta identity has access, then refresh discovery here.</li>
                  </ol>
                  <a href="https://www.facebook.com/business/instagram/getting-started" target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex font-semibold text-blue-700 underline underline-offset-2">Meta Instagram Business setup guide</a>
                </details>
              ) : undefined}
            />

            <AssetGroup
              title="Meta Pixels / Datasets"
              group={result.pixels}
              renderItem={(item) => (
                <>
                  <p className="text-xs font-semibold text-slate-900">{item.name}</p>
                  <p className="mt-1 font-mono text-[10px] text-slate-500">{item.id}</p>
                  <p className="mt-1 text-[11px] text-slate-600">Available through: {item.businessName}</p>
                  <p className="mt-1 text-[11px] text-amber-700">Selected ad-account access has not been verified yet.</p>
                </>
              )}
              setupGuidance={showSetupGuides ? (
                <details className="text-xs">
                  <summary className="cursor-pointer font-semibold text-blue-700">How to create or share a Pixel / Dataset</summary>
                  <ol className="mt-2 list-decimal space-y-1 pl-4 leading-5 text-slate-600">
                    <li>In Events Manager, choose Connect data → Web → Meta Pixel, or select an existing Dataset/Pixel.</li>
                    <li>Install it using manual setup, a supported partner integration or your tag manager, then configure and test events.</li>
                    <li>Share the data source with the correct Business Portfolio and grant the ad account the access it needs.</li>
                    <li>Return and refresh Meta checks. A visible Pixel does not by itself prove that the selected ad account can use it.</li>
                  </ol>
                  <a href="https://eventsmanager.facebook.com/business/tools/meta-pixel" target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex font-semibold text-blue-700 underline underline-offset-2">Open Meta Events Manager</a>
                </details>
              ) : undefined}
            />
          </div>

          {result.warnings.length > 0 && (
            <details className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <summary className="cursor-pointer text-xs font-semibold text-amber-900">Discovery warnings ({result.warnings.length})</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[11px] leading-5 text-amber-900">
                {result.warnings.map((warning, index) => <li key={index}>{warning}</li>)}
              </ul>
            </details>
          )}
        </>
      )}

      <div className="mt-5 rounded-lg border border-blue-100 bg-blue-50 p-3">
        <p className="text-xs font-semibold text-blue-900">No provider assets were changed</p>
        <p className="mt-1 text-xs leading-5 text-blue-800">
          AdSyntra only read Meta permission and asset data. Page-to-ad-account compatibility and Pixel-to-selected-account sharing still require a dedicated relationship check before any campaign is created.
        </p>
      </div>
    </section>
  );
}
