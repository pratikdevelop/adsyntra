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
  | "not_checked"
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
  discoverySource: string;
}

interface MetaPage {
  id: string;
  name: string;
  category: string | null;
  source: string[];
  tasks: string[];
  canAdvertise: boolean | null;
  adAccountAssociation:
    | "promoted_under_selected_account"
    | "not_listed_under_selected_account"
    | "permission_missing"
    | "unable_to_verify"
    | "not_checked";
}

interface MetaInstagramAccount {
  /** Canonical Instagram User ID. */
  id: string;
  /** Separate Meta Business Asset ID; not a second Instagram profile ID. */
  businessAssetId?: string | null;
  username: string | null;
  name: string | null;
  source: string[];
  businessId: string | null;
}

interface MetaPixel {
  id: string;
  name: string;
  businessId: string | null;
  businessName: string | null;
  source: string[];
  selectedAdAccountAssociation:
    | "available_through_selected_account"
    | "not_available_through_selected_account"
    | "permission_missing"
    | "unable_to_verify"
    | "not_checked";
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
  not_checked: "Not checked",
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
  accordion = false,
}: {
  title: string;
  group: MetaAssetGroup<T>;
  renderItem: (item: T) => ReactNode;
  setupGuidance?: ReactNode;
  accordion?: boolean;
}) {
  const content = (
    <>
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
    </>
  );

  if (accordion) {
    return (
      <details className="group rounded-xl border border-slate-200 bg-white">
        <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-4 py-4 [&::-webkit-details-marker]:hidden">
          <span className="text-sm font-semibold text-slate-900">{title}</span>
          <span className="flex items-center gap-2">
            {group.items.length > 0 && (
              <span className="text-[11px] text-slate-500">{group.items.length} found</span>
            )}
            <StatusPill status={group.status} />
            <span aria-hidden="true" className="text-slate-400 transition group-open:rotate-180">⌄</span>
          </span>
        </summary>
        <div className="border-t border-slate-100 px-4 pb-4 pt-1">
          {content}
        </div>
      </details>
    );
  }

  return (
    <section className="rounded-xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <StatusPill status={group.status} />
      </div>
      {content}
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

  const fallbackAssetGroup = <T,>(assetName: string): MetaAssetGroup<T> => ({
    status: error ? "unable_to_verify" : "not_checked",
    items: [],
    message: !enabled
      ? "Connect Meta Ads to let AdSyntra check which " + assetName + " this identity can access."
      : error
        ? "AdSyntra could not verify " + assetName + " right now. Review the connection or permissions, then refresh the checks."
        : isLoading
          ? "Checking accessible " + assetName + "…"
          : "No successful discovery has run yet. Refresh Meta checks to look for existing " + assetName + ".",
  });

  const displayResult: MetaDiscoveryResponse | null = result ?? (showSetupGuides ? {
    success: true,
    apiVersion: "—",
    checkedAt: "",
    permissions: [],
    selectedAdAccount: null,
    businessPortfolios: fallbackAssetGroup<MetaBusinessPortfolio>("Business Portfolios"),
    pages: fallbackAssetGroup<MetaPage>("Facebook Pages"),
    instagramAccounts: fallbackAssetGroup<MetaInstagramAccount>("Instagram professional accounts"),
    pixels: fallbackAssetGroup<MetaPixel>("Pixels / Datasets"),
    warnings: [],
    readOnly: true,
  } : null);

  const selectedAdAccountPagesGroup: MetaAssetGroup<MetaPage> | null = displayResult
    ? (() => {
        const items = displayResult.pages.items.filter(
          (item) => item.adAccountAssociation === "promoted_under_selected_account",
        );
        const pageLookupWarning = displayResult.warnings.find((warning) =>
          warning.includes("Pages previously promoted under the selected Ad Account could not be loaded"),
        );
        const lookupFailed = Boolean(pageLookupWarning);
        const permissionMissing = displayResult.pages.items.some(
          (item) => item.adAccountAssociation === "permission_missing",
        ) || Boolean(pageLookupWarning && /permission/i.test(pageLookupWarning));
        const status: ReadinessStatus = !displayResult.selectedAdAccount
          ? "not_selected"
          : items.length > 0
            ? "ready"
            : permissionMissing
              ? "permission_missing"
              : lookupFailed
                ? "unable_to_verify"
                : "no_assets";
        const message = !displayResult.selectedAdAccount
          ? "Select a Meta Ad Account to check its previously promoted Pages."
          : items.length > 0
            ? `${items.length} Page${items.length === 1 ? "" : "s"} returned by the selected Ad Account's previously promoted Pages relationship.`
            : permissionMissing
              ? "Meta did not provide enough Page permission to verify the selected Ad Account relationship."
              : lookupFailed
                ? "Meta could not verify the selected Ad Account's previously promoted Pages. Review the discovery warnings and retry."
                : "Meta did not return any Pages previously promoted under this Ad Account. This does not prove a Page cannot be selected in a new campaign; the campaign Page selector remains the final check.";
        return { ...displayResult.pages, status, items, message };
      })()
    : null;

  const selectedAdAccountInstagramGroup: MetaAssetGroup<MetaInstagramAccount> | null = displayResult
    ? (() => {
        const items = displayResult.instagramAccounts.items.filter(
          (item) => item.source.includes("selected_ad_account_connection"),
        );
        const lookupFailed = displayResult.warnings.some((warning) =>
          warning.includes("Instagram identities linked to the selected ad account could not be loaded") ||
          warning.includes("selected account's linked Instagram identities were not checked"),
        );
        const status: ReadinessStatus = !displayResult.selectedAdAccount
          ? "not_selected"
          : items.length > 0
            ? "ready"
            : lookupFailed
              ? "unable_to_verify"
              : "no_assets";
        const message = !displayResult.selectedAdAccount
          ? "Select a Meta Ad Account to check its connected Instagram identities."
          : items.length > 0
            ? `${items.length} Instagram identit${items.length === 1 ? "y" : "ies"} returned directly by the selected Ad Account.`
            : lookupFailed
              ? "Meta could not verify Instagram identities connected directly to the selected Ad Account. Review the discovery warnings and retry."
              : "Meta did not return an Instagram identity directly connected to this Ad Account. Instagram profiles visible elsewhere in a Business Portfolio are not listed here.";
        return { ...displayResult.instagramAccounts, status, items, message };
      })()
    : null;

  const providerSettingsWarnings = (displayResult?.warnings ?? []).filter((warning) =>
    !/Pixel|Dataset/i.test(warning) &&
    /Meta permissions could not be verified|selected Meta ad account|selected Ad Account|selected ad account|selected account's linked Instagram/i.test(warning),
  );

  if (!isLoaded || (!enabled && !showSetupGuides)) return null;

  return (
    <section className={showSetupGuides ? "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7" : "mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-600">Meta Ads</p>
          <h2 className="mt-1 text-lg font-bold text-slate-950">{showSetupGuides ? "Selected Ad Account connections" : "Business assets and permissions"}</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-500">
            {showSetupGuides
              ? "Meta connections below are scoped to the selected Ad Account: its owning Business Portfolio, Pages previously promoted under it, and Instagram identities returned directly by it. Portfolio-wide asset inventories are not repeated here."
              : "When Meta Ads is connected, AdSyntra checks the permissions and assets visible to that identity. This is read-only; AdSyntra does not claim, create or link assets."}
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

      {enabled && isLoading && !result && !error && (
        <p className="mt-4 text-sm text-slate-500">Checking Meta permissions and accessible business assets…</p>
      )}

      {displayResult && (
        <>
          {result && (
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
            <span>Graph API {result.apiVersion}</span>
            {lastChecked && <span>Checked {lastChecked}</span>}
            <span>{result.readOnly ? "Read-only check" : "Provider state check"}</span>
          </div>
          )}

          {result && (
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
          )}

          {result && (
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
                {result.selectedAdAccount.business ? (
                  <p className="mt-1 text-xs text-slate-500">Business Portfolio linked to this Ad Account: {result.selectedAdAccount.business.name || result.selectedAdAccount.business.id}</p>
                ) : result.selectedAdAccount.readiness === "unable_to_verify" ? (
                  <p className="mt-1 text-xs text-amber-700">AdSyntra could not verify the owning Business Portfolio relationship for this Ad Account. This is unverified, not confirmation that no Business Portfolio is linked.</p>
                ) : (
                  <p className="mt-1 text-xs text-amber-700">Meta did not return an owning Business Portfolio for this selected Ad Account. The ad account can still be active; AdSyntra will not infer a Business Portfolio from Pages or Instagram identities visible elsewhere.</p>
                )}
                {!showSetupGuides && result.selectedAdAccount.linkedInstagramAccounts.length > 0 && (
                  <p className="mt-2 text-xs text-slate-600">
                    Linked Instagram identities: {result.selectedAdAccount.linkedInstagramAccounts.map((item) => item.username ? `@${item.username}` : item.id).join(", ")}
                  </p>
                )}
              </>
            )}
          </div>
          )}

          <div className={showSetupGuides ? "mt-4 flex flex-col gap-3" : "mt-4 grid gap-3 lg:grid-cols-2"}>
            {!showSetupGuides && (
            <AssetGroup
              title="Meta Business Portfolios"
              group={displayResult.businessPortfolios}
              renderItem={(item) => (
                <>
                  <p className="text-xs font-semibold text-slate-900">{item.name}</p>
                  <p className="mt-1 font-mono text-[10px] text-slate-500">{item.id}</p>
                  <p className="mt-1 text-[11px] text-slate-600">
                    Role: {item.permittedRoles.length ? item.permittedRoles.join(", ") : "Not returned"}
                    {item.verificationStatus ? ` · Verification: ${item.verificationStatus}` : ""}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Discovered through: {item.discoverySource === "selected_ad_account_owner"
                      ? "Selected Ad Account ownership"
                      : item.discoverySource === "connected_meta_identity_and_selected_ad_account"
                        ? "Meta identity and selected Ad Account"
                        : "Connected Meta identity"}
                  </p>
                </>
              )}
              accordion={showSetupGuides}
              setupGuidance={showSetupGuides ? (
                <div className="text-xs">
                  <p className="font-semibold text-slate-800">Setup guidance</p>
                  <ol className="mt-2 list-decimal space-y-1 pl-4 leading-5 text-slate-600">
                    <li>Open Meta Business Settings and check whether you already have a suitable portfolio. Reuse it instead of creating a duplicate.</li>
                    <li>If none is available, create a portfolio for your own business in Meta Business Suite and complete the details Meta requests.</li>
                    <li>Give your connected Meta identity Business Admin access, then add or assign the relevant Page and ad account.</li>
                    <li>Return here and refresh Meta checks to verify that the portfolio is visible.</li>
                  </ol>
                  <a href="https://business.facebook.com/settings" target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex font-semibold text-blue-700 underline underline-offset-2">Open Meta Business Settings</a>
                </div>
              ) : undefined}
            />
            )}

            <AssetGroup
              title={showSetupGuides ? "Facebook Pages previously promoted under this Ad Account" : "Facebook Pages"}
              group={showSetupGuides ? selectedAdAccountPagesGroup ?? displayResult.pages : displayResult.pages}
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
                    Access: {showSetupGuides ? "Previously promoted under the selected Ad Account" : item.source.join(", ")}. Tasks: {item.tasks.length ? item.tasks.join(", ") : "Not returned"}.
                  </p>
                  {item.canAdvertise === false && <p className="mt-1 text-[11px] text-amber-700">The returned Page tasks do not include ADVERTISE or MANAGE.</p>}
                  {!showSetupGuides && (
                    <p className="mt-1 text-[11px] text-slate-600">
                      Selected Ad Account relationship: {item.adAccountAssociation === "promoted_under_selected_account"
                        ? "Previously promoted under this account"
                        : item.adAccountAssociation === "not_listed_under_selected_account"
                          ? "Not listed in this account's promoted Pages"
                          : item.adAccountAssociation === "permission_missing"
                            ? "Could not check — permission missing"
                            : item.adAccountAssociation === "unable_to_verify"
                              ? "Could not verify"
                              : "Not checked"}
                    </p>
                  )}
                  {!showSetupGuides && item.adAccountAssociation === "not_listed_under_selected_account" && (
                    <p className="mt-1 text-[11px] text-amber-700">Meta did not return this Page from the selected account's promote_pages list. This means no prior promoted relationship was found; it does not prove the Page is incompatible with every campaign objective.</p>
                  )}
                </>
              )}
              accordion={showSetupGuides}
              setupGuidance={showSetupGuides ? (
                <div className="text-xs space-y-3">
                  <div>
                    <p className="font-semibold text-slate-800">Setup guidance</p>
                    <ol className="mt-2 list-decimal space-y-1 pl-4 leading-5 text-slate-600">
                      <li>Use an existing Page when possible. Otherwise create a Page with your business name and category.</li>
                      <li>In Meta Business Settings, add the Page to the correct customer-owned Business Portfolio.</li>
                      <li>Assign the connected identity the Page tasks required by your campaign workflow, such as MANAGE or ADVERTISE.</li>
                      <li>Refresh Meta checks here to update the discovered Page inventory.</li>
                    </ol>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                      <a href="https://www.facebook.com/pages/create" target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-700 underline underline-offset-2">Create a Facebook Page</a>
                      <a href="https://business.facebook.com/settings" target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-700 underline underline-offset-2">Business Settings</a>
                    </div>
                  </div>
                  <div className="rounded-lg border border-blue-100 bg-blue-50 p-3">
                    <p className="font-semibold text-blue-900">How to manually verify this Page can be selected for the chosen Ad Account</p>
                    <ol className="mt-2 list-decimal space-y-1 pl-4 leading-5 text-blue-900">
                      <li>Open <strong>Ads Manager</strong> and choose the same Ad Account selected in AdSyntra.</li>
                      <li>Start a campaign as a <strong>draft only</strong>. Continue to the <strong>Ad</strong> level and find the <strong>Identity</strong> section.</li>
                      <li>Open the <strong>Facebook Page</strong> selector and look for this Page.</li>
                      <li>If the Page appears and can be selected, Meta currently exposes it for that ad setup. Do not publish the draft just to test access.</li>
                      <li>If it is missing, check that the connected Facebook identity has Page access with the required advertising task, and that the correct Business Portfolio and Ad Account are selected.</li>
                    </ol>
                    <a href="https://adsmanager.facebook.com/" target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex font-semibold text-blue-700 underline underline-offset-2">Open Meta Ads Manager</a>
                  </div>
                  <p className="text-[11px] leading-5 text-slate-500">AdSyntra's <strong>Previously promoted</strong> result is a separate read-only signal from Meta's promote_pages edge. A Page not listed there can still be available in a new campaign flow.</p>
                </div>
              ) : undefined}
            />

            <AssetGroup
              title={showSetupGuides ? "Instagram identities connected to this Ad Account" : "Instagram identities"}
              group={showSetupGuides ? selectedAdAccountInstagramGroup ?? displayResult.instagramAccounts : displayResult.instagramAccounts}
              renderItem={(item) => (
                <>
                  <p className="text-xs font-semibold text-slate-900">{item.username ? `@${item.username}` : item.name || `Instagram ${item.id}`}</p>
                  <p className="mt-1 font-mono text-[10px] text-slate-500">{item.id}</p>
                  <p className="mt-1 text-[11px] text-slate-600">Access: {showSetupGuides ? "Directly connected to the selected Ad Account" : item.source.join(", ")}</p>
                </>
              )}
              accordion={showSetupGuides}
              setupGuidance={showSetupGuides ? (
                <div className="space-y-3 text-xs leading-5 text-slate-600">
                  <div className="rounded-lg border border-slate-200 p-3">
                    <p className="font-semibold text-slate-800">Don't have an Instagram account yet?</p>
                    <p className="mt-1">Create a regular Instagram account first. After signing in, follow the steps below to switch it to a Professional Business account.</p>
                    <a href="https://www.instagram.com/accounts/emailsignup/" target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex font-semibold text-blue-700 underline underline-offset-2">Create an Instagram account</a>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-800">Set up from the Instagram app</p>
                    <ol className="mt-2 list-decimal space-y-1 pl-4">
                      <li>Open Instagram and go to your profile.</li>
                      <li>Tap the menu, then open <strong>Settings and activity</strong>.</li>
                      <li>Under <strong>For professionals</strong>, open <strong>Account type and tools</strong>.</li>
                      <li>Choose <strong>Switch to professional account</strong>, continue and select the category that best describes your business.</li>
                      <li>Choose <strong>Business</strong> (Creator is intended for public figures, artists and content creators), then continue.</li>
                      <li>Add business contact details, or skip them if you do not want to provide or display contact information.</li>
                      <li>When offered, connect an existing Facebook Page to enable connected experiences such as ads and cross-posting. This step is optional in Instagram's setup flow, but the relevant Page/ad-account relationship may be required for specific AdSyntra campaign workflows.</li>
                    </ol>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-800">Set up from Instagram on the web</p>
                    <p className="mt-1">Open <strong>More → Settings</strong>, find <strong>For professionals → Account type and tools</strong>, choose <strong>Switch to professional account</strong>, select <strong>Business</strong>, choose a category and finish the prompts.</p>
                  </div>
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                    <p className="font-semibold">Before switching</p>
                    <p className="mt-1">A private personal account becomes public when switched to a professional account. Instagram also accepts pending follow requests automatically. Review this privacy change before continuing.</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-800">Add the Instagram account to your Business Portfolio</p>
                    <p className="mt-1">Switching to a Professional Business account does not automatically add it as an asset in Meta Business Suite. To make it discoverable through Business Portfolio inventory:</p>
                    <ol className="mt-2 list-decimal space-y-1 pl-4">
                      <li>Open Meta Business Suite and select the customer-owned Business Portfolio you want to use.</li>
                      <li>Go to <strong>Settings → Accounts → Instagram accounts</strong>.</li>
                      <li>Select <strong>Add → Add Instagram account</strong>, sign in to the Instagram account and confirm the prompts.</li>
                      <li>Make sure the Facebook identity connected to AdSyntra has access to that portfolio and the Instagram asset. If the Instagram account is already owned by another portfolio, ask its admin about access instead of trying to claim it twice.</li>
                    </ol>
                    <a href="https://business.facebook.com/settings" target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex font-semibold text-blue-700 underline underline-offset-2">Open Meta Business Settings</a>
                  </div>
                  <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-blue-900">
                    <p className="font-semibold">Why AdSyntra may not show it yet</p>
                    <p className="mt-1">{showSetupGuides
                      ? "Provider Settings lists only Instagram identities returned directly by the selected Ad Account. A profile visible elsewhere in Meta Business settings is not repeated here unless Meta also returns it through this Ad Account. The campaign Identity selector is the final availability check."
                      : "AdSyntra checks Instagram accounts returned through accessible Facebook Pages, the selected ad account and discovered Business Portfolios. A Professional account that is not linked to an accessible Page, added to a visible Business Portfolio or connected to the selected ad account may not appear."}</p>
                  </div>
                  <p>After linking or adding the account, return to AdSyntra and select <strong>Refresh Meta checks</strong>. Discovery is read-only; it does not add or claim the Instagram asset for you.</p>
                  <a href="https://www.facebook.com/business/instagram/getting-started" target="_blank" rel="noopener noreferrer" className="inline-flex font-semibold text-blue-700 underline underline-offset-2">Open the official Meta Instagram Business setup guide</a>
                  <a href="https://developers.facebook.com/docs/business-management-apis/business-asset-management/guides/instagram-accounts" target="_blank" rel="noopener noreferrer" className="inline-flex font-semibold text-blue-700 underline underline-offset-2">Meta developer guide: Instagram Business assets</a>
                </div>
              ) : undefined}
            />

            {!showSetupGuides && (
            <AssetGroup
              title="Meta Pixels / Datasets"
              group={displayResult.pixels}
              renderItem={(item) => (
                <>
                  <p className="text-xs font-semibold text-slate-900">{item.name}</p>
                  <p className="mt-1 font-mono text-[10px] text-slate-500">{item.id}</p>
                  <p className="mt-1 text-[11px] text-slate-600">
                    Discovered through: {[
                      item.businessName ? `Business Portfolio: ${item.businessName}` : null,
                      item.source.includes("selected_ad_account") ? "Selected Ad Account" : null,
                    ].filter(Boolean).join(" · ") || "Meta asset inventory"}
                  </p>
                  <p className={`mt-1 text-[11px] font-medium ${
                    item.selectedAdAccountAssociation === "available_through_selected_account"
                      ? "text-emerald-700"
                      : item.selectedAdAccountAssociation === "not_available_through_selected_account"
                        ? "text-amber-700"
                        : "text-slate-600"
                  }`}>
                    Selected Ad Account: {item.selectedAdAccountAssociation === "available_through_selected_account"
                      ? "Available — returned by the selected account's Pixel inventory"
                      : item.selectedAdAccountAssociation === "not_available_through_selected_account"
                        ? "Not returned by the selected account's Pixel inventory"
                        : item.selectedAdAccountAssociation === "permission_missing"
                          ? "Could not check — permission missing"
                          : item.selectedAdAccountAssociation === "unable_to_verify"
                            ? "Could not verify"
                            : "Not checked"}
                  </p>
                </>
              )}
              accordion={showSetupGuides}
              setupGuidance={showSetupGuides ? (
                <div className="space-y-3 text-xs">
                  <div>
                    <p className="font-semibold text-slate-800">How AdSyntra verifies the selected Ad Account</p>
                    <p className="mt-1 leading-5 text-slate-600">AdSyntra now reads the selected account's own <strong>/{"{ad_account_id}"}/adspixels</strong> inventory, the same account-scoped lookup used by Campaign Creation. When a Pixel appears in that response, it is marked <strong>Available</strong> for the selected account. This is a read-only check and does not change sharing.</p>
                    <p className="mt-3 font-semibold text-slate-800">How to verify or fix access manually in Meta</p>
                    <ol className="mt-2 list-decimal space-y-1 pl-4 leading-5 text-slate-600">
                      <li>Open <strong>Meta Business Settings</strong> for the Business Portfolio that owns this Pixel / Dataset.</li>
                      <li>Go to <strong>Data Sources → Datasets</strong> (some accounts label this <strong>Datasets & Pixels</strong>), then select the correct Pixel / Dataset.</li>
                      <li>Open its <strong>Connected assets</strong> tab.</li>
                      <li>Check whether the exact Ad Account selected in AdSyntra is listed. Match the account ID, not only the display name.</li>
                      <li>If the account is listed but AdSyntra cannot verify it, return to Provider Settings and refresh the Meta checks. If the account is absent, an authorised Business admin can connect it manually.</li>
                    </ol>
                    <a href="https://business.facebook.com/settings/datasets" target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex font-semibold text-blue-700 underline underline-offset-2">Open Business Settings → Datasets</a>
                  </div>
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                    <p className="font-semibold">If the Ad Account is not listed</p>
                    <ol className="mt-2 list-decimal space-y-1 pl-4 leading-5">
                      <li>Only if you own the Dataset or have the required business admin control, choose <strong>Connect assets</strong> (or <strong>Add assets</strong>).</li>
                      <li>Select <strong>Ad accounts</strong>, choose the exact Ad Account, and confirm with <strong>Add</strong>.</li>
                      <li>If another Business Portfolio owns the Dataset, ask that Portfolio's admin to grant the appropriate access or share the Dataset. Do not try to claim an asset owned by another business.</li>
                      <li>Return to AdSyntra and refresh Meta checks.</li>
                    </ol>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-800">Understanding the result</p>
                    <p className="mt-1 leading-5 text-slate-600">If the Pixel is returned by the selected Ad Account's inventory, AdSyntra marks it available for campaign selection. If it is found only under a Business Portfolio and not returned by the selected account, use Connected assets to review or grant access. AdSyntra never calls an access-changing sharing operation automatically.</p>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    <a href="https://eventsmanager.facebook.com/business/tools/meta-pixel" target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-700 underline underline-offset-2">Open Meta Events Manager</a>
                    <a href="https://developers.facebook.com/docs/business-management-apis/business-asset-management/overview/" target="_blank" rel="noopener noreferrer" className="font-semibold text-blue-700 underline underline-offset-2">Meta Business Asset Management documentation</a>
                  </div>
                </div>
              ) : undefined}
            />
            )}
          </div>

          {(showSetupGuides ? providerSettingsWarnings : displayResult.warnings).length > 0 && (
            <details className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <summary className="cursor-pointer text-xs font-semibold text-amber-900">Discovery warnings ({(showSetupGuides ? providerSettingsWarnings : displayResult.warnings).length})</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[11px] leading-5 text-amber-900">
                {(showSetupGuides ? providerSettingsWarnings : displayResult.warnings).map((warning, index) => <li key={index}>{warning}</li>)}
              </ul>
            </details>
          )}
        </>
      )}

      <div className="mt-5 rounded-lg border border-blue-100 bg-blue-50 p-3">
        <p className="text-xs font-semibold text-blue-900">No provider assets were changed</p>
        <p className="mt-1 text-xs leading-5 text-blue-800">
          {showSetupGuides
            ? "AdSyntra only reads the selected Ad Account's Business Portfolio, previously promoted Pages and directly connected Instagram identities. It does not create, claim, assign, share or modify provider assets. Pixel selection remains in Campaign Creation, where the selected Ad Account's Pixel inventory is used."
            : "AdSyntra only reads Meta permissions and asset relationships here; it does not create, claim, assign, share or modify provider assets. For Pages, the result shows whether Meta lists the Page among those previously promoted under the selected Ad Account; the guide above explains how to check current Page availability in a draft ad. For Pixels / Datasets, AdSyntra checks the selected Ad Account's own Pixel inventory read-only, matching the lookup used by Campaign Creation."}
        </p>
      </div>
    </section>
  );
}
