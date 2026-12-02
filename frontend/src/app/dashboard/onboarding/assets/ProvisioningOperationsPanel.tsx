"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@clerk/nextjs";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000";

type ProvisioningKind =
  | "google_create_client_account"
  | "meta_create_business_portfolio"
  | "meta_create_ad_account";

type ProvisioningStatus =
  | "awaiting_confirmation"
  | "confirmed"
  | "in_progress"
  | "partially_completed"
  | "requires_user_action"
  | "completed"
  | "blocked"
  | "failed"
  | "reconciliation_required"
  | "cancelled";

interface BusinessProfile {
  businessName: string;
  businessEmail: string;
  industry?: { code: string; label: string };
  timezone: string;
  currency: string;
}

interface MetaPage {
  id: string;
  name: string;
  source: string[];
  tasks: string[];
}

interface MetaBusiness {
  id: string;
  name: string;
  permittedRoles: string[];
}

interface MetaDiscovery {
  permissions: Array<{ name: string; state: string }>;
  pages: { items: MetaPage[]; status: string };
  businessPortfolios: { items: MetaBusiness[]; status: string };
}

interface ProviderEligibility {
  status: string;
}

interface ProvisioningOperation {
  id: string;
  provider: "google" | "meta";
  kind: ProvisioningKind;
  status: ProvisioningStatus;
  setupSnapshot: Record<string, string>;
  steps: Array<{
    key: string;
    status: string;
    providerResourceId?: string;
    message?: string;
    attemptCount?: number;
  }>;
  googleCustomerId?: string;
  businessPortfolioId?: string;
  adAccountId?: string;
  lastError?: { code: string; message: string; retryable: boolean };
  createdAt: string;
  updatedAt: string;
}

interface OperationResponse {
  success: true;
  operation: ProvisioningOperation | null;
  message?: string;
}

interface Props {
  enabled: boolean;
  runId: string;
  providerStatuses?: Partial<Record<"google" | "meta", ProviderEligibility>>;
}

const META_VERTICALS = [
  ["ADVERTISING", "Advertising"],
  ["AUTOMOTIVE", "Automotive"],
  ["CONSUMER_PACKAGED_GOODS", "Consumer packaged goods"],
  ["ECOMMERCE", "E-commerce"],
  ["EDUCATION", "Education"],
  ["ENERGY_AND_UTILITIES", "Energy and utilities"],
  ["ENTERTAINMENT_AND_MEDIA", "Entertainment and media"],
  ["FINANCIAL_SERVICES", "Financial services"],
  ["GAMING", "Gaming"],
  ["GOVERNMENT_AND_POLITICS", "Government and politics"],
  ["MARKETING", "Marketing"],
  ["ORGANIZATIONS_AND_ASSOCIATIONS", "Organizations and associations"],
  ["PROFESSIONAL_SERVICES", "Professional services"],
  ["RETAIL", "Retail"],
  ["TECHNOLOGY", "Technology"],
  ["TELECOM", "Telecom"],
  ["TRAVEL", "Travel"],
  ["OTHER", "Other"],
] as const;

function statusLabel(status: string): string {
  return status.replaceAll("_", " ");
}

export default function ProvisioningOperationsPanel({
  enabled,
  runId,
  providerStatuses = {},
}: Props) {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [meta, setMeta] = useState<MetaDiscovery | null>(null);
  const [kind, setKind] = useState<ProvisioningKind>("meta_create_business_portfolio");
  const [businessName, setBusinessName] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerAdminEmail, setCustomerAdminEmail] = useState("");
  const [accountName, setAccountName] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [timeZone, setTimeZone] = useState("Asia/Kolkata");
  const [vertical, setVertical] = useState("ADVERTISING");
  const [primaryPageId, setPrimaryPageId] = useState("");
  const [businessPortfolioId, setBusinessPortfolioId] = useState("");
  const [endAdvertiser, setEndAdvertiser] = useState("");
  const [mediaAgency, setMediaAgency] = useState("NONE");
  const [partner, setPartner] = useState("NONE");
  const [operation, setOperation] = useState<ProvisioningOperation | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [setupLoaded, setSetupLoaded] = useState(false);

  const manageablePages = useMemo(
    () => meta?.pages.items.filter((page) => page.tasks.some((task) => task.toUpperCase() === "MANAGE")) ?? [],
    [meta],
  );
  const businessOwnedManageablePages = useMemo(
    () => manageablePages.filter((page) =>
      page.source.some((source) => source.toLowerCase() === "business_owned"),
    ),
    [manageablePages],
  );
  const adminBusinesses = useMemo(
    () => meta?.businessPortfolios.items.filter((business) =>
      business.permittedRoles.some((role) => role.toUpperCase() === "ADMIN"),
    ) ?? [],
    [meta],
  );

  const request = useCallback(async <T,>(
    path: string,
    method: "GET" | "POST",
    body?: unknown,
  ): Promise<T> => {
    const token = await getToken();
    if (!token) throw new Error("Unable to get your AdSyntra authentication token.");
    const response = await fetch(API_BASE_URL + path, {
      method,
      headers: {
        Authorization: "Bearer " + token,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      cache: "no-store",
    });
    const payload = await response.json().catch(() => ({})) as {
      message?: string;
      success?: boolean;
      operation?: ProvisioningOperation;
    };
    if (!response.ok || payload.success === false) {
      throw new Error(payload.message || `Request failed (HTTP ${response.status}).`);
    }
    return payload as T;
  }, [getToken]);

  const loadSetup = useCallback(async () => {
    if (!enabled || !isSignedIn || !runId) return;
    setIsLoading(true);
    setError("");
    try {
      const [businessPayload, historyPayload] = await Promise.all([
        request<{ profile: BusinessProfile | null }>("/api/onboarding/business-profile", "GET"),
        request<{ operations: ProvisioningOperation[] }>(
          `/api/onboarding/runs/${encodeURIComponent(runId)}/provisioning-operations`,
          "GET",
        ),
      ]);
      const metaPayload = await request<MetaDiscovery>("/api/auth/meta-assets/discovery", "GET")
        .catch(() => null);
      const nextProfile = businessPayload.profile;
      setProfile(nextProfile);
      setMeta(metaPayload);
      const latestOperation = historyPayload.operations?.[0] ?? null;
      if (latestOperation) {
        setOperation(latestOperation);
        setKind(latestOperation.kind);
        const saved = latestOperation.setupSnapshot;
        if (latestOperation.kind === "google_create_client_account") {
          setCustomerName(saved.customerName ?? "");
          setCustomerAdminEmail(saved.customerAdminEmail ?? nextProfile?.businessEmail ?? "");
          setCurrency(saved.currencyCode ?? nextProfile?.currency ?? "INR");
        } else if (latestOperation.kind === "meta_create_business_portfolio") {
          setBusinessName(saved.businessName ?? "");
          setPrimaryPageId(saved.primaryPageId ?? "");
          setVertical(saved.vertical ?? "OTHER");
        } else {
          setBusinessPortfolioId(saved.businessPortfolioId ?? "");
          setAccountName(saved.accountName ?? "");
          setCurrency(saved.currency ?? nextProfile?.currency ?? "INR");
          setEndAdvertiser(saved.endAdvertiser ?? "");
          setMediaAgency(saved.mediaAgency ?? "NONE");
          setPartner(saved.partner ?? "NONE");
        }
        setTimeZone(saved.timeZone ?? nextProfile?.timezone ?? "Asia/Kolkata");
      }
      if (nextProfile) {
        setBusinessName((current) => current || nextProfile.businessName);
        setCustomerName((current) => current || nextProfile.businessName);
        setCustomerAdminEmail((current) => current || nextProfile.businessEmail);
        setAccountName((current) => current || `${nextProfile.businessName} Ads`);
        setCurrency(current => current === "INR" ? nextProfile.currency : current);
        setTimeZone(current => current === "Asia/Kolkata" ? nextProfile.timezone : current);
        const profileVertical = nextProfile.industry?.code?.toUpperCase() ?? "";
        setVertical(META_VERTICALS.some(([value]) => value === profileVertical) ? profileVertical : "OTHER");
      }
      if (metaPayload) {
        const firstManageablePage = metaPayload.pages.items.find((page) =>
          page.tasks.some((task) => task.toUpperCase() === "MANAGE"),
        );
        setPrimaryPageId((current) => current || firstManageablePage?.id || "");
        const nextAdminBusinesses = metaPayload.businessPortfolios.items.filter((business) =>
          business.permittedRoles.some((role) => role.toUpperCase() === "ADMIN"),
        );
        setBusinessPortfolioId((current) => current || nextAdminBusinesses[0]?.id || "");
        const nextOwnedPage = metaPayload.pages.items.find((page) =>
          page.source.some((source) => source.toLowerCase() === "business_owned") &&
          page.tasks.some((task) => task.toUpperCase() === "MANAGE"),
        );
        setEndAdvertiser((current) => current || nextOwnedPage?.id || "");
      }
      setSetupLoaded(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load provisioning setup details.");
    } finally {
      setIsLoading(false);
    }
  }, [enabled, isSignedIn, runId, request]);

  useEffect(() => {
    if (enabled && isLoaded && isSignedIn) void loadSetup();
  }, [enabled, isLoaded, isSignedIn, loadSetup]);

  const refreshOperation = useCallback(async (operationId: string) => {
    const payload = await request<OperationResponse>(
      `/api/onboarding/provisioning-operations/${encodeURIComponent(operationId)}`,
      "GET",
    );
    if (payload.operation) setOperation(payload.operation);
  }, [request]);

  const setupSnapshot = useMemo((): Record<string, string> => {
    if (kind === "google_create_client_account") {
      return {
        customerName,
        customerAdminEmail,
        currencyCode: currency.toUpperCase(),
        timeZone,
      };
    }
    if (kind === "meta_create_business_portfolio") {
      return {
        businessName,
        primaryPageId,
        vertical,
        timeZone,
      };
    }
    return {
      businessPortfolioId,
      accountName,
      currency: currency.toUpperCase(),
      timeZone,
      endAdvertiser,
      mediaAgency,
      partner,
    };
  }, [
    kind,
    customerName,
    customerAdminEmail,
    currency,
    timeZone,
    businessName,
    primaryPageId,
    vertical,
    businessPortfolioId,
    accountName,
    endAdvertiser,
    mediaAgency,
    partner,
  ]);

  const selectedProvider = kind === "google_create_client_account" ? "google" : "meta";
  const existingAccountFound = providerStatuses[selectedProvider]?.status === "existing_account_available";
  const metaPortfolioAlreadyExists = kind === "meta_create_business_portfolio" &&
    (meta?.businessPortfolios.items.length ?? 0) > 0;
  const providerStatus = providerStatuses[selectedProvider]?.status;
  const providerReadinessConfirmed = selectedProvider === "google"
    ? providerStatus === "ready_for_confirmation"
    : providerStatus === "conditional";
  const canPrepare = setupLoaded && Boolean(profile) && providerReadinessConfirmed &&
    !existingAccountFound && !metaPortfolioAlreadyExists &&
    (kind !== "meta_create_business_portfolio" || Boolean(primaryPageId)) &&
    (kind !== "meta_create_ad_account" || Boolean(meta && businessPortfolioId && endAdvertiser));

  const preparePreview = async () => {
    setIsLoading(true);
    setError("");
    setNotice("");
    try {
      const payload = await request<OperationResponse & { reused?: boolean }>(
        `/api/onboarding/runs/${encodeURIComponent(runId)}/provisioning-operations`,
        "POST",
        {
          provider: selectedProvider,
          kind,
          idempotencyKey: crypto.randomUUID(),
          setupSnapshot,
        },
      );
      if (payload.operation) {
        setOperation(payload.operation);
        setNotice(payload.reused
          ? "The matching setup preview already exists. Review it before continuing."
          : "Setup preview saved. No provider asset has been created.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to prepare the setup preview.");
    } finally {
      setIsLoading(false);
    }
  };

  const confirmOperation = async () => {
    if (!operation) return;
    setIsLoading(true);
    setError("");
    setNotice("");
    try {
      const payload = await request<OperationResponse>(
        `/api/onboarding/provisioning-operations/${encodeURIComponent(operation.id)}/confirm`,
        "POST",
        { confirmed: true },
      );
      if (payload.operation) setOperation(payload.operation);
      setNotice("Your approval is recorded. Provider execution has not started.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to record your confirmation.");
    } finally {
      setIsLoading(false);
    }
  };

  const executeOperation = async () => {
    if (!operation) return;
    const accepted = window.confirm(
      "This step may create a real advertising account or Business Portfolio if AdSyntra's provider access is enabled. No campaign, budget or payment method will be created. Continue?",
    );
    if (!accepted) return;
    setIsLoading(true);
    setError("");
    setNotice("");
    try {
      const payload = await request<OperationResponse>(
        `/api/onboarding/provisioning-operations/${encodeURIComponent(operation.id)}/execute`,
        "POST",
        {},
      );
      if (payload.operation) setOperation(payload.operation);
      setNotice(payload.message || "Provisioning execution finished. Review the saved operation status.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Provisioning execution could not be started.");
      await refreshOperation(operation.id).catch(() => undefined);
    } finally {
      setIsLoading(false);
    }
  };

  const reconcileOperation = async () => {
    if (!operation) return;
    setIsLoading(true);
    setError("");
    setNotice("");
    try {
      const payload = await request<OperationResponse>(
        `/api/onboarding/provisioning-operations/${encodeURIComponent(operation.id)}/reconcile`,
        "POST",
        {},
      );
      if (payload.operation) setOperation(payload.operation);
      setNotice("Provider inventory was checked. No second create request was sent.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Provider reconciliation failed.");
    } finally {
      setIsLoading(false);
    }
  };

  const cancelOperation = async () => {
    if (!operation) return;
    setIsLoading(true);
    setError("");
    setNotice("");
    try {
      await request<OperationResponse>(
        `/api/onboarding/provisioning-operations/${encodeURIComponent(operation.id)}/cancel`,
        "POST",
        { cancelled: true },
      );
      setOperation(null);
      setNotice("Unused setup preview cancelled. You can now correct the details and prepare another preview.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The operation could not be safely cancelled.");
    } finally {
      setIsLoading(false);
    }
  };

  const retryOperation = async () => {
    if (!operation) return;
    setIsLoading(true);
    setError("");
    setNotice("");
    try {
      const payload = await request<OperationResponse>(
        `/api/onboarding/provisioning-operations/${encodeURIComponent(operation.id)}/retry`,
        "POST",
        { acknowledged: true },
      );
      if (payload.operation) setOperation(payload.operation);
      setNotice("Operation re-armed. Review the setup and start it separately.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The operation could not be safely retried.");
    } finally {
      setIsLoading(false);
    }
  };

  if (!enabled || !isLoaded || !isSignedIn) return null;

  const setupLocked = isLoading ||
    Boolean(operation && !["completed", "cancelled"].includes(operation.status));

  return (
    <section className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-blue-700">AdSyntra provisioning workflow</p>
          <h3 className="mt-1 text-base font-bold text-slate-950">Prepare, approve and track account setup</h3>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-slate-600">
            This workflow checks existing assets, records your approval and tracks every provider step. It does not start until you explicitly choose Start setup.
          </p>
        </div>
        <button type="button" onClick={() => void loadSetup()} disabled={isLoading} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50">
          {isLoading ? "Loading…" : "Refresh provider assets"}
        </button>
      </div>

      {error && <div role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{error}</div>}
      {notice && <div role="status" className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</div>}

      {!setupLoaded && <p className="mt-3 text-xs text-slate-500">Loading your business and Meta asset details…</p>}

      {setupLoaded && (
        <div className="mt-4 space-y-3">
          <label className="block text-xs font-semibold text-slate-700">
            Setup operation
            <select value={kind} disabled={isLoading || Boolean(operation && !["completed", "cancelled"].includes(operation.status))} onChange={(event) => { setKind(event.target.value as ProvisioningKind); setOperation(null); setNotice(""); }} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 disabled:cursor-not-allowed disabled:bg-slate-100">
              <option value="google_create_client_account">Google Ads — create client account under AdSyntra MCC</option>
              <option value="meta_create_business_portfolio">Meta — create customer-owned Business Portfolio</option>
              <option value="meta_create_ad_account">Meta — create Ad Account inside existing Portfolio</option>
            </select>
          </label>

          {kind === "google_create_client_account" && (
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-xs font-semibold text-slate-700">New Google Ads account name
                <input disabled={setupLocked} value={customerName} onChange={(event) => setCustomerName(event.target.value)} maxLength={160} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal"/>
              </label>
              <label className="text-xs font-semibold text-slate-700">Customer Google Ads Admin email
                <input disabled={setupLocked} type="email" value={customerAdminEmail} onChange={(event) => setCustomerAdminEmail(event.target.value)} maxLength={320} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal"/>
              </label>
              <label className="text-xs font-semibold text-slate-700">Currency
                <input disabled={setupLocked} value={currency} onChange={(event) => setCurrency(event.target.value.toUpperCase())} maxLength={3} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal"/>
              </label>
              <label className="text-xs font-semibold text-slate-700">IANA time zone
                <input disabled={setupLocked} value={timeZone} onChange={(event) => setTimeZone(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal"/>
              </label>
            </div>
          )}

          {kind === "meta_create_business_portfolio" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700">Business Portfolio name
                <input disabled={setupLocked} value={businessName} onChange={(event) => setBusinessName(event.target.value)} maxLength={160} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal"/>
              </label>
              <label className="text-xs font-semibold text-slate-700">Primary Facebook Page
                <select disabled={setupLocked} value={primaryPageId} onChange={(event) => setPrimaryPageId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal">
                  <option value="">Select a Page with MANAGE access</option>
                  {manageablePages.map((page) => <option key={page.id} value={page.id}>{page.name} · {page.id}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-700">Business vertical
                <select disabled={setupLocked} value={vertical} onChange={(event) => setVertical(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal">
                  {META_VERTICALS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-700">Business time zone
                <input disabled={setupLocked} value={timeZone} onChange={(event) => setTimeZone(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal"/>
              </label>
            </div>
          )}

          {kind === "meta_create_ad_account" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-700">Business Portfolio
                <select disabled={setupLocked} value={businessPortfolioId} onChange={(event) => setBusinessPortfolioId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal">
                  <option value="">Select a Business Portfolio with ADMIN access</option>
                  {adminBusinesses.map((business) => <option key={business.id} value={business.id}>{business.name} · {business.id}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-700">Ad Account name
                <input disabled={setupLocked} value={accountName} onChange={(event) => setAccountName(event.target.value)} maxLength={160} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal"/>
              </label>
              <label className="text-xs font-semibold text-slate-700">Currency
                <input disabled={setupLocked} value={currency} onChange={(event) => setCurrency(event.target.value.toUpperCase())} maxLength={3} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal"/>
              </label>
              <label className="text-xs font-semibold text-slate-700">Business-owned Page with MANAGE access
                <select disabled={setupLocked} value={endAdvertiser} onChange={(event) => setEndAdvertiser(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal">
                  <option value="">Select a business-owned Page</option>
                  {businessOwnedManageablePages.map((page) => <option key={page.id} value={page.id}>{page.name} · {page.id}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-700">Time zone
                <input disabled={setupLocked} value={timeZone} onChange={(event) => setTimeZone(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal"/>
              </label>
              <label className="text-xs font-semibold text-slate-700">Media agency
                <select disabled={setupLocked} value={mediaAgency} onChange={(event) => setMediaAgency(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal">
                  <option value="NONE">NONE — no media agency</option>
                  <option value="UNFOUND">UNFOUND — agency not represented on Meta</option>
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-700">Partner
                <select disabled={setupLocked} value={partner} onChange={(event) => setPartner(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal">
                  <option value="NONE">NONE — no partner</option>
                  <option value="UNFOUND">UNFOUND — partner not represented on Meta</option>
                </select>
              </label>
            </div>
          )}

          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
            <strong>Important:</strong> The preview does not create an asset. After approval, Start setup may create a real provider account only when the relevant Google/Meta access and server-side feature flags are enabled. No campaign, budget or payment method is created. Google sends an Admin invitation to the Google identity email you enter above; that recipient must accept it. Google may also reject API-created client accounts unless the advertiser has spent more than USD 1,000 and is in good policy standing.
          </div>

          {meta && kind.startsWith("meta_") && (
            <p className="text-[11px] leading-5 text-slate-500">
              Meta permissions: {meta.permissions.map((permission) => `${permission.name}: ${permission.state}`).join(" · ")}
              {timeZone !== "Asia/Kolkata" && !["Asia/Kolkata", "Asia/Calcutta"].includes(timeZone)
                ? " · This implementation currently maps Meta's numeric timezone ID only for Asia/Kolkata."
                : ""}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void preparePreview()}
              disabled={isLoading || !canPrepare}
              className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isLoading ? "Saving…" : "Prepare setup preview"}
            </button>
            {!providerReadinessConfirmed && <span className="text-xs text-amber-800">Provider connection, discovery and account-creation eligibility must be confirmed before preparing a preview.</span>}
            {existingAccountFound && <span className="text-xs text-amber-800">An active account is already available; select and reuse it instead.</span>}
            {metaPortfolioAlreadyExists && <span className="text-xs text-amber-800">A Business Portfolio already exists; use it instead of creating another one.</span>}
          </div>

          {operation && (
            <div className="rounded-xl border border-slate-300 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Saved provisioning operation</p>
                  <p className="mt-1 text-sm font-bold text-slate-950">{operation.kind.replaceAll("_", " ")}</p>
                  <p className="mt-1 text-[11px] text-slate-500">Operation ID: {operation.id}</p>
                </div>
                <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-[10px] font-semibold uppercase text-slate-700">
                  {statusLabel(operation.status)}
                </span>
              </div>
              <dl className="mt-3 grid gap-2 border-y border-slate-100 py-3 sm:grid-cols-2">
                {Object.entries(operation.setupSnapshot).map(([key, value]) => (
                  <div key={key} className="min-w-0">
                    <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{key.replaceAll(/([A-Z])/g, " $1").replaceAll("_", " ")}</dt>
                    <dd className="mt-0.5 break-words text-xs text-slate-800">{value}</dd>
                  </div>
                ))}
              </dl>
              <ol className="mt-3 space-y-2">
                {operation.steps.map((step) => (
                  <li key={step.key} className="flex flex-wrap items-start justify-between gap-2 border-t border-slate-100 pt-2">
                    <div>
                      <p className="text-xs font-semibold text-slate-800">{step.key.replaceAll("_", " ")}</p>
                      {step.message && <p className="mt-0.5 text-[11px] text-slate-600">{step.message}</p>}
                      {step.providerResourceId && <p className="mt-0.5 break-all text-[11px] text-emerald-700">Provider ID: {step.providerResourceId}</p>}
                    </div>
                    <span className="text-[10px] font-semibold uppercase text-slate-500">{statusLabel(step.status)}</span>
                  </li>
                ))}
              </ol>
              {operation.lastError && (
                <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
                  {operation.lastError.message} · {operation.lastError.code}
                </p>
              )}
              {operation.status === "awaiting_confirmation" && (
                <button type="button" onClick={() => void confirmOperation()} disabled={isLoading} className="mt-4 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
                  Confirm these account details
                </button>
              )}
              {operation.status === "confirmed" && (
                <button type="button" onClick={() => void executeOperation()} disabled={isLoading} className="mt-4 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
                  Start setup
                </button>
              )}
              {operation.status === "partially_completed" && (
                <button type="button" onClick={() => void executeOperation()} disabled={isLoading} className="mt-4 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
                  Continue verified steps
                </button>
              )}
              {operation.status === "reconciliation_required" && (
                <button type="button" onClick={() => void reconcileOperation()} disabled={isLoading} className="mt-4 rounded-lg bg-amber-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
                  Reconcile with provider (read-only)
                </button>
              )}
              {operation.status === "requires_user_action" && (
                <button type="button" onClick={() => void retryOperation()} disabled={isLoading} className="mt-4 rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
                  I’ve resolved the issue — re-arm safely
                </button>
              )}
              {["awaiting_confirmation", "confirmed", "requires_user_action"].includes(operation.status) &&
                !operation.googleCustomerId && !operation.businessPortfolioId && !operation.adAccountId &&
                !operation.steps.some((step) => step.providerResourceId || (step.key.startsWith("create_") && step.status === "completed")) && (
                <button type="button" onClick={() => void cancelOperation()} disabled={isLoading} className="mt-4 ml-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50">
                  Cancel unused setup preview
                </button>
              )}
              {operation.status === "completed" && (
                <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs leading-5 text-emerald-800">
                  {operation.kind === "google_create_client_account" ? (
                    <>
                      <strong>{operation.steps.some((step) => step.key.startsWith("create_") && step.message?.toLowerCase().includes("reused"))
                        ? "Existing AdSyntra Google Ads account reused and verified under the MCC."
                        : "Google Ads account created and verified under the AdSyntra MCC."}</strong>
                      <p className="mt-1">An Admin invitation is confirmed for {operation.setupSnapshot.customerAdminEmail}. The recipient must accept that invitation. After acceptance, reconnect or refresh Google Ads in Account Connections so the account appears in your customer identity.</p>
                    </>
                  ) : operation.kind === "meta_create_business_portfolio" ? (
                    <>
                      <strong>{operation.steps.some((step) => step.key.startsWith("create_") && step.message?.toLowerCase().includes("reused"))
                        ? "Existing customer-owned Meta Business Portfolio reused and verified."
                        : "Customer-owned Meta Business Portfolio created and verified."}</strong>
                      <p className="mt-1">Refresh Meta assets, then prepare the separate Ad Account setup using this Portfolio. No Ad Account, campaign, budget or payment method was created by this step.</p>
                    </>
                  ) : (
                    <>
                      <strong>{operation.steps.some((step) => step.key.startsWith("create_") && step.message?.toLowerCase().includes("reused"))
                        ? "Existing AdSyntra Meta Ad Account reused and verified."
                        : "Meta Ad Account created and verified."}</strong>
                      <p className="mt-1">The account has been saved in AdSyntra Account Connections. Select it before continuing to campaign setup.</p>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
