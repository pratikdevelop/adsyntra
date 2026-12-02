"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@clerk/nextjs";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000";

type ProvisioningKind = "meta_create_business_portfolio" | "meta_create_ad_account";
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

interface ProvisioningOperation {
  id: string;
  provider: "meta";
  kind: ProvisioningKind;
  status: ProvisioningStatus;
  setupSnapshot: Record<string, string>;
  steps: Array<{
    key: string;
    status: string;
    providerResourceId?: string;
    message?: string;
  }>;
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
  reused?: boolean;
}

interface SetupContext {
  profile: BusinessProfile;
  meta: MetaDiscovery;
}

interface Props {
  enabled: boolean;
  runId: string;
  canStart: boolean;
  onRefresh?: () => Promise<void>;
}

const META_VERTICALS = new Set([
  "ADVERTISING", "AUTOMOTIVE", "CONSUMER_PACKAGED_GOODS", "ECOMMERCE",
  "EDUCATION", "ENERGY_AND_UTILITIES", "ENTERTAINMENT_AND_MEDIA",
  "FINANCIAL_SERVICES", "GAMING", "GOVERNMENT_AND_POLITICS", "MARKETING",
  "ORGANIZATIONS_AND_ASSOCIATIONS", "PROFESSIONAL_SERVICES", "RETAIL",
  "TECHNOLOGY", "TELECOM", "TRAVEL", "OTHER",
]);

const STEP_LABELS: Record<string, string> = {
  review_business_portfolio_details: "Review business details",
  create_meta_business_portfolio: "Create Business Portfolio",
  rediscover_and_verify_business_portfolio: "Verify Business Portfolio with Meta",
  review_meta_ad_account_details: "Review advertising account details",
  create_meta_ad_account: "Create advertising account",
  rediscover_and_verify_meta_ad_account: "Verify advertising account with Meta",
};

function statusLabel(status: string): string {
  return status.replaceAll("_", " ");
}

function isUnresolved(status: ProvisioningStatus): boolean {
  return !["completed", "cancelled"].includes(status);
}

export default function ProvisioningOperationsPanel({ enabled, runId, canStart, onRefresh }: Props) {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [context, setContext] = useState<SetupContext | null>(null);
  const [operation, setOperation] = useState<ProvisioningOperation | null>(null);
  const [setupLoaded, setSetupLoaded] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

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
      success?: boolean;
      message?: string;
    };
    if (!response.ok || payload.success === false) {
      throw new Error(payload.message || `Request failed (HTTP ${response.status}).`);
    }
    return payload as T;
  }, [getToken]);

  const loadSetup = useCallback(async (): Promise<SetupContext | null> => {
    if (!enabled || !isSignedIn || !runId) return null;
    setIsLoading(true);
    setError("");
    try {
      const [businessPayload, historyPayload, metaPayload] = await Promise.all([
        request<{ profile: BusinessProfile | null }>("/api/onboarding/business-profile", "GET"),
        request<{ operations: ProvisioningOperation[] }>(
          `/api/onboarding/runs/${encodeURIComponent(runId)}/provisioning-operations`,
          "GET",
        ),
        request<MetaDiscovery>("/api/auth/meta-assets/discovery", "GET"),
      ]);
      if (!businessPayload.profile) throw new Error("Save your business profile before setting up Meta Ads.");
      if (!metaPayload?.pages?.items || !metaPayload?.businessPortfolios?.items) {
        throw new Error("Meta asset discovery did not return a complete Page and Business Portfolio inventory.");
      }

      const nextContext = { profile: businessPayload.profile, meta: metaPayload };
      setContext(nextContext);
      const latestMetaOperation = historyPayload.operations?.find(
        (item) => item.provider === "meta" && item.status !== "cancelled",
      ) ?? null;
      setOperation(latestMetaOperation);
      setSetupLoaded(true);
      return nextContext;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load your business and Meta asset details.");
      setSetupLoaded(true);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [enabled, isSignedIn, request, runId]);

  useEffect(() => {
    if (enabled && isLoaded && isSignedIn) void loadSetup();
  }, [enabled, isLoaded, isSignedIn, loadSetup]);

  const buildAutomaticPlan = (source: SetupContext): {
    kind: ProvisioningKind;
    setupSnapshot: Record<string, string>;
  } => {
    const { profile, meta } = source;
    if (!["Asia/Kolkata", "Asia/Calcutta"].includes(profile.timezone)) {
      throw new Error("AdSyntra's current Meta integration only has a verified timezone mapping for Asia/Kolkata. No setup preview was created; the Meta timezone mapping must be completed before this business can continue.");
    }
    const manageablePages = meta.pages.items.filter((page) =>
      page.tasks.some((task) => task.toUpperCase() === "MANAGE"),
    );
    const adminBusinesses = meta.businessPortfolios.items.filter((business) =>
      business.permittedRoles.some((role) => role.toUpperCase() === "ADMIN"),
    );

    if (adminBusinesses.length > 0) {
      const normalizedBusinessName = profile.businessName.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      const matchingPortfolios = adminBusinesses.filter((business) =>
        business.name.toLowerCase().includes(normalizedBusinessName),
      );
      const portfolio = matchingPortfolios.length === 1
        ? matchingPortfolios[0]
        : adminBusinesses.length === 1
          ? adminBusinesses[0]
          : null;
      if (!portfolio) {
        throw new Error("More than one Meta Business Portfolio has Admin access and none can be matched unambiguously to your saved business name. Update the AdSyntra business profile or resolve the Portfolio ownership before continuing; AdSyntra will not guess which business should own the Ad Account.");
      }
      const businessOwnedPage = manageablePages.find((page) =>
        page.source.some((sourceName) => sourceName.toLowerCase() === "business_owned"),
      );
      if (!businessOwnedPage) {
        throw new Error("Meta discovery did not find a business-owned Facebook Page with MANAGE access. AdSyntra cannot safely prepare an Ad Account without it.");
      }
      return {
        kind: "meta_create_ad_account",
        setupSnapshot: {
          businessPortfolioId: portfolio.id,
          accountName: `${profile.businessName} Ads`.slice(0, 160),
          currency: profile.currency.toUpperCase(),
          timeZone: profile.timezone,
          endAdvertiser: businessOwnedPage.id,
          mediaAgency: "NONE",
          partner: "NONE",
        },
      };
    }

    if (meta.businessPortfolios.items.length > 0) {
      throw new Error("A Business Portfolio already exists, but the connected Meta identity is not confirmed as its admin. AdSyntra will not create a duplicate Portfolio.");
    }

    const primaryPage = manageablePages[0];
    if (!primaryPage) {
      throw new Error("Meta discovery did not find a Facebook Page with MANAGE access. Connect or obtain Page admin access before automated Business Portfolio setup.");
    }
    const rawVertical = profile.industry?.code?.toUpperCase() ?? "OTHER";
    return {
      kind: "meta_create_business_portfolio",
      setupSnapshot: {
        businessName: profile.businessName,
        primaryPageId: primaryPage.id,
        vertical: META_VERTICALS.has(rawVertical) ? rawVertical : "OTHER",
        timeZone: profile.timezone,
      },
    };
  };

  const preparePreview = async (source?: SetupContext) => {
    const activeContext = source ?? context;
    if (!activeContext) {
      setError("Business profile and Meta discovery are not ready. Refresh provider assets and try again.");
      return;
    }
    setIsLoading(true);
    setError("");
    setNotice("");
    try {
      const plan = buildAutomaticPlan(activeContext);
      const payload = await request<OperationResponse>(
        `/api/onboarding/runs/${encodeURIComponent(runId)}/provisioning-operations`,
        "POST",
        {
          provider: "meta",
          kind: plan.kind,
          idempotencyKey: crypto.randomUUID(),
          setupSnapshot: plan.setupSnapshot,
        },
      );
      if (payload.operation) {
        setOperation(payload.operation);
        setNotice(payload.reused
          ? "Your saved Meta setup review was restored. Check the summary before approving it."
          : "AdSyntra prepared the Meta setup summary. No provider asset has been created.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to prepare the automated Meta setup summary.");
    } finally {
      setIsLoading(false);
    }
  };

  const continueSetup = async () => {
    const refreshed = await loadSetup();
    if (!refreshed) return;
    const adminPortfolioIsVisible = refreshed.meta.businessPortfolios.items.some((business) =>
      business.permittedRoles.some((role) => role.toUpperCase() === "ADMIN"),
    );
    if (!adminPortfolioIsVisible) {
      setError("Meta has verified the earlier setup step, but the new Business Portfolio is not yet visible with Admin access in discovery. Refresh Meta assets and reconcile this step; AdSyntra will not send another Portfolio creation request.");
      return;
    }
    await preparePreview(refreshed);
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
      setNotice("Your approval is recorded. Start setup to send the approved request to Meta.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to record your approval.");
    } finally {
      setIsLoading(false);
    }
  };

  const executeOperation = async () => {
    if (!operation) return;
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
      setNotice(payload.message || "Meta setup execution finished. Review the saved progress below.");
      if (payload.operation?.status === "completed" && payload.operation.kind === "meta_create_ad_account") {
        window.location.reload();
        return;
      }
      if (payload.operation?.status === "completed" && onRefresh) {
        await loadSetup();
        await onRefresh();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Meta setup could not be started.");
      if (operation) {
        const latest = await request<OperationResponse>(
          `/api/onboarding/provisioning-operations/${encodeURIComponent(operation.id)}`,
          "GET",
        ).catch(() => null);
        if (latest?.operation) setOperation(latest.operation);
      }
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
      setNotice("AdSyntra checked Meta inventory. No duplicate create request was sent.");
      if (onRefresh) await onRefresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Meta asset reconciliation failed.");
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
      setNotice("The saved Meta operation is ready for a safe retry. Review its status before continuing.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The Meta operation could not be re-armed.");
    } finally {
      setIsLoading(false);
    }
  };

  const pageName = (id: string | undefined) =>
    context?.meta.pages.items.find((page) => page.id === id)?.name ?? "Discovered Facebook Page";
  const portfolioName = (id: string | undefined) =>
    context?.meta.businessPortfolios.items.find((business) => business.id === id)?.name ?? "Business Portfolio";

  if (!enabled || !isLoaded || !isSignedIn) return null;

  const hasActiveOperation = Boolean(operation && isUnresolved(operation.status));
  const isBusy = isLoading || hasActiveOperation;

  return (
    <section className="mt-4 rounded-xl border border-blue-100 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-blue-700">Automated Meta setup</p>
          <h5 className="mt-1 text-sm font-bold text-slate-950">AdSyntra selects and prepares the required steps</h5>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-slate-600">
            Existing assets are checked first. Business name, industry, currency, time zone and Page details are taken from your saved profile and Meta discovery. You only review and approve the resulting summary.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadSetup()}
          disabled={isLoading}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50"
        >
          {isLoading ? "Refreshing…" : "Refresh Meta assets"}
        </button>
      </div>

      {error && <div role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{error}</div>}
      {notice && <div role="status" className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</div>}
      {!setupLoaded && <p className="mt-3 text-xs text-slate-500">Loading the saved business profile and Meta assets…</p>}

      {setupLoaded && !operation && context && (
        <div className="mt-4">
          <div className="rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-700">
            <p><strong>Business:</strong> {context.profile.businessName}</p>
            <p><strong>Currency and time zone:</strong> {context.profile.currency} · {context.profile.timezone}</p>
            <p><strong>Managed Pages discovered:</strong> {context.meta.pages.items.filter((page) => page.tasks.some((task) => task.toUpperCase() === "MANAGE")).length}</p>
            <p><strong>Business Portfolios discovered:</strong> {context.meta.businessPortfolios.items.length}</p>
          </div>
          {canStart ? (
            <button
              type="button"
              onClick={() => void preparePreview()}
              disabled={isBusy || !context}
              className="mt-3 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isLoading ? "Preparing review…" : "Review automated Meta setup"}
            </button>
          ) : (
            <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
              AdSyntra has paused new Meta creation requests until app-level access and authorised tests are verified. Your saved profile and discovery results remain available.
            </p>
          )}
        </div>
      )}

      {operation && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Your setup review</p>
              <p className="mt-1 text-sm font-bold text-slate-950">
                {operation.kind === "meta_create_business_portfolio" ? "Create a Business Portfolio" : "Create an Ad Account"}
              </p>
            </div>
            <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-semibold uppercase text-slate-700">
              {statusLabel(operation.status)}
            </span>
          </div>

          <dl className="mt-3 grid gap-2 rounded-lg bg-white p-3 sm:grid-cols-2">
            {operation.kind === "meta_create_business_portfolio" ? (
              <>
                <div><dt className="text-[10px] font-semibold uppercase text-slate-500">Business Portfolio</dt><dd className="mt-0.5 text-xs text-slate-900">{operation.setupSnapshot.businessName}</dd></div>
                <div><dt className="text-[10px] font-semibold uppercase text-slate-500">Primary Facebook Page</dt><dd className="mt-0.5 text-xs text-slate-900">{pageName(operation.setupSnapshot.primaryPageId)}</dd></div>
                <div><dt className="text-[10px] font-semibold uppercase text-slate-500">Industry</dt><dd className="mt-0.5 text-xs text-slate-900">{operation.setupSnapshot.vertical?.replaceAll("_", " ")}</dd></div>
                <div><dt className="text-[10px] font-semibold uppercase text-slate-500">Time zone</dt><dd className="mt-0.5 text-xs text-slate-900">{operation.setupSnapshot.timeZone}</dd></div>
              </>
            ) : (
              <>
                <div><dt className="text-[10px] font-semibold uppercase text-slate-500">Business Portfolio</dt><dd className="mt-0.5 text-xs text-slate-900">{portfolioName(operation.setupSnapshot.businessPortfolioId)}</dd></div>
                <div><dt className="text-[10px] font-semibold uppercase text-slate-500">Ad Account name</dt><dd className="mt-0.5 text-xs text-slate-900">{operation.setupSnapshot.accountName}</dd></div>
                <div><dt className="text-[10px] font-semibold uppercase text-slate-500">Business-owned Page</dt><dd className="mt-0.5 text-xs text-slate-900">{pageName(operation.setupSnapshot.endAdvertiser)}</dd></div>
                <div><dt className="text-[10px] font-semibold uppercase text-slate-500">Currency and time zone</dt><dd className="mt-0.5 text-xs text-slate-900">{operation.setupSnapshot.currency} · {operation.setupSnapshot.timeZone}</dd></div>
              </>
            )}
          </dl>

          <ol className="mt-3 space-y-2">
            {operation.steps.map((step) => (
              <li key={step.key} className="flex flex-wrap items-start justify-between gap-2 border-t border-slate-200 pt-2">
                <div>
                  <p className="text-xs font-semibold text-slate-800">{STEP_LABELS[step.key] ?? "Verify setup step"}</p>
                  {step.message && <p className="mt-0.5 text-[11px] text-slate-600">{step.message}</p>}
                </div>
                <span className="text-[10px] font-semibold uppercase text-slate-500">{statusLabel(step.status)}</span>
              </li>
            ))}
          </ol>

          {operation.lastError && (
            <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
              {operation.lastError.message}
            </p>
          )}

          {operation.status === "awaiting_confirmation" && canStart && (
            <button type="button" onClick={() => void confirmOperation()} disabled={isLoading} className="mt-4 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
              Approve these details
            </button>
          )}
          {operation.status === "confirmed" && canStart && (
            <button type="button" onClick={() => void executeOperation()} disabled={isLoading} className="mt-4 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
              {isLoading ? "Starting…" : "Start Meta setup"}
            </button>
          )}
          {operation.status === "partially_completed" && canStart && (
            <button type="button" onClick={() => void executeOperation()} disabled={isLoading} className="mt-4 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
              Continue verified setup steps
            </button>
          )}
          {operation.status === "reconciliation_required" && (
            <button type="button" onClick={() => void reconcileOperation()} disabled={isLoading} className="mt-4 rounded-lg bg-amber-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
              Reconcile with Meta (read-only)
            </button>
          )}
          {operation.status === "requires_user_action" && canStart && (
            <button type="button" onClick={() => void retryOperation()} disabled={isLoading} className="mt-4 rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
              Retry after resolving the issue
            </button>
          )}
          {operation.status === "completed" && operation.kind === "meta_create_business_portfolio" && (
            <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
              <p className="text-xs font-semibold text-emerald-900">Business Portfolio created and verified.</p>
              <p className="mt-1 text-xs leading-5 text-emerald-800">AdSyntra has saved this result. The next step is to reuse this Portfolio and prepare the Ad Account only when Meta app access permits it.</p>
              {canStart ? (
                <button type="button" onClick={() => void continueSetup()} disabled={isLoading} className="mt-3 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
                  {isLoading ? "Checking Meta…" : "Continue Meta setup"}
                </button>
              ) : (
                <p className="mt-2 text-xs text-amber-900">Ad Account automation is waiting on AdSyntra's Meta app access verification.</p>
              )}
            </div>
          )}
          {operation.status === "completed" && operation.kind === "meta_create_ad_account" && (
            <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs leading-5 text-emerald-900">
              <p className="font-semibold">Meta Ad Account created and verified.</p>
              <p className="mt-1">AdSyntra is refreshing Account Connections so the new account can be selected. No campaign, budget or payment method was created.</p>
            </div>
          )}
          {["awaiting_confirmation", "confirmed", "requires_user_action"].includes(operation.status) && !operation.steps.some((step) => step.key.startsWith("create_") && step.status === "completed") && (
            <p className="mt-3 text-[11px] leading-5 text-slate-500">No provider create request is sent until you approve the summary and start setup. No campaign, budget or payment method is created.</p>
          )}
        </div>
      )}
    </section>
  );
}
