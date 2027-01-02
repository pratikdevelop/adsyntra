"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@clerk/nextjs";
import { convertMetaCityRadiusUnit, getMetaCityRadiusBounds, getMetaCityRadiusError, type MetaCityDistanceUnit } from "@/features/campaign-builder/meta-location-targeting";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000";

type MetaRecoveryPagePost = {
  id: string;
  message: string;
  permalinkUrl: string | null;
  createdTime: string | null;
};

type MetaRecoveryCityBucket = "geo_locations" | "excluded_geo_locations";
type MetaRecoveryCityTarget = { key: string; radius: string | null; distanceUnit: MetaCityDistanceUnit | null };
function isRecoveryRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function readMetaRecoveryCityTargets(targetingText: string): Record<MetaRecoveryCityBucket, MetaRecoveryCityTarget[]> {
  try {
    const root: unknown = JSON.parse(targetingText);
    const readBucket = (bucket: MetaRecoveryCityBucket): MetaRecoveryCityTarget[] => {
      if (!isRecoveryRecord(root)) return [];
      const geo = root[bucket];
      if (!isRecoveryRecord(geo) || !Array.isArray(geo.cities)) return [];
      return geo.cities.flatMap((value) => {
        if (!isRecoveryRecord(value) || typeof value.key !== "string") return [];
        return [{
          key: value.key,
          radius: typeof value.radius === "number" || typeof value.radius === "string" ? String(value.radius) : null,
          distanceUnit: value.distance_unit === "mile" || value.distance_unit === "kilometer" ? value.distance_unit : null,
        }];
      });
    };
    return { geo_locations: readBucket("geo_locations"), excluded_geo_locations: readBucket("excluded_geo_locations") };
  } catch {
    return { geo_locations: [], excluded_geo_locations: [] };
  }
}
function updateMetaRecoveryCityTargetingText(
  targetingText: string,
  bucket: MetaRecoveryCityBucket,
  index: number,
  patch: { radius?: string | null; distanceUnit?: MetaCityDistanceUnit },
): string {
  try {
    const root: unknown = JSON.parse(targetingText);
    if (!isRecoveryRecord(root)) return targetingText;
    const geo = root[bucket];
    if (!isRecoveryRecord(geo) || !Array.isArray(geo.cities) || !isRecoveryRecord(geo.cities[index])) return targetingText;
    const city = { ...geo.cities[index] };
    if (patch.radius !== undefined) {
      if (patch.radius === null || !patch.radius.trim()) {
        delete city.radius;
        delete city.distance_unit;
      } else {
        city.radius = Number(patch.radius);
        city.distance_unit = patch.distanceUnit ?? (city.distance_unit === "mile" ? "mile" : "kilometer");
      }
    } else if (patch.distanceUnit !== undefined && city.radius !== undefined) {
      city.distance_unit = patch.distanceUnit;
    }
    geo.cities = geo.cities.map((item, itemIndex) => itemIndex === index ? city : item);
    return JSON.stringify(root, null, 2);
  } catch {
    return targetingText;
  }
}

async function requestMetaRecoveryPagePosts(
  getToken: () => Promise<string | null>,
  pageId: string,
  after?: string,
): Promise<{ posts: MetaRecoveryPagePost[]; nextCursor: string | null }> {
  const token = await getToken();
  if (!token) throw new Error("Please sign in again.");
  const url = new URL(`${API_BASE_URL}/api/campaigns/lookups/meta/pages/${encodeURIComponent(pageId)}/posts`);
  if (after) url.searchParams.set("after", after);
  const response = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    cache: "no-store",
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success !== true) {
    throw new Error(payload.message || "Unable to load published posts for this Facebook Page.");
  }
  return {
    posts: Array.isArray(payload.posts) ? payload.posts as MetaRecoveryPagePost[] : [],
    nextCursor: payload.pagination?.nextCursor ?? null,
  };
}

type MetaRecoveryPageResource = {
  id: string;
  name?: string;
  instagram_business_account?: { id: string; username?: string } | null;
};

type MetaRecoveryPageLookup = {
  pages: MetaRecoveryPageResource[];
  nextCursor: string | null;
};

async function requestMetaRecoveryPages(
  getToken: () => Promise<string | null>,
  after?: string,
): Promise<MetaRecoveryPageLookup> {
  const token = await getToken();
  if (!token) throw new Error("Please sign in again.");
  const url = new URL(`${API_BASE_URL}/api/campaigns/lookups/meta/pages`);
  if (after) url.searchParams.set("after", after);
  const response = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    cache: "no-store",
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success !== true) {
    throw new Error(payload.message || "Unable to load Facebook Pages connected to this Meta account.");
  }
  const pages = Array.isArray(payload.pages)
    ? payload.pages.filter((page: unknown): page is MetaRecoveryPageResource =>
        isRecoveryRecord(page) && typeof page.id === "string" &&
        (page.instagram_business_account == null ||
          (isRecoveryRecord(page.instagram_business_account) &&
            typeof page.instagram_business_account.id === "string" &&
            (!("username" in page.instagram_business_account) ||
              typeof page.instagram_business_account.username === "string"))))
    : [];
  return {
    pages,
    nextCursor: typeof payload.pagination?.nextCursor === "string"
      ? payload.pagination.nextCursor
      : null,
  };
}

type RecoveryProviderSummary = {
  provider: "googleAds" | "metaAds" | string;
  platformLabel: string;
  accountId: string | null;
  creationStatus: string;
  deliveryStatus: string;
  providerCampaignId: string | null;
  providerCampaignResourceName: string | null;
  lastError: string | null;
  lastErrorStatusCode: number | null;
  consumptionStatus: string | null;
  hasRemoteResources: boolean;
  needsAttention: boolean;
  resources: Array<{
    resourceType: string;
    resourceId: string;
    resourceName?: string;
    status?: string;
  }>;
};

type RecoveryDetails = {
  campaignName: string;
  provider?: "googleAds" | "metaAds";
  platformLabel: string;
  failedStep: string;
  status: string;
  message: string;
  retryCount: number;
  retryLimit: number | null;
  retryAllowed: boolean;
  providerSummary?: RecoveryProviderSummary;
  otherProviders?: RecoveryProviderSummary[];
  onboardingRunId?: string | null;
  hasSavedAiDraft?: boolean;
  creativeSettings: {
    name: string;
    pageId: string;
    instagramActorId: string;
    format: string;
    destinationType: string;
    existingPostId: string;
    primaryText: string;
    headline: string;
    description: string;
    imageUrl: string;
    destinationUrl: string;
    callToAction: string;
  };
  settings: {
    name: string;
    budgetLevel: string;
    dailyBudgetAmount: number | null;
    lifetimeBudgetAmount: number | null;
    startTime: string;
    endTime: string;
    optimizationGoal: string;
    billingEvent: string;
    targeting: Record<string, unknown>;
  };
  availableBillingEvents: string[];
};

export default function CampaignRetryPage() {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [campaignId, setCampaignId] = useState("");
  const [recovery, setRecovery] = useState<RecoveryDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [name, setName] = useState("");
  const [dailyBudget, setDailyBudget] = useState("");
  const [lifetimeBudget, setLifetimeBudget] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [billingEvent, setBillingEvent] = useState("");
  const [targetingText, setTargetingText] = useState("{}");
  const metaRecoveryCityTargets = readMetaRecoveryCityTargets(targetingText);
  const updateRecoveryCityTarget = (bucket: MetaRecoveryCityBucket, index: number, patch: { radius?: string | null; distanceUnit?: MetaCityDistanceUnit }) => {
    setTargetingText((current) => updateMetaRecoveryCityTargetingText(current, bucket, index, patch));
  };
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [creativeName, setCreativeName] = useState("");
  const [pageId, setPageId] = useState("");
  const [useExistingPagePost, setUseExistingPagePost] = useState(false);
  const [existingPostId, setExistingPostId] = useState("");
  const [pagePosts, setPagePosts] = useState<MetaRecoveryPagePost[]>([]);
  const [pagePostsLoading, setPagePostsLoading] = useState(false);
  const [pagePostsError, setPagePostsError] = useState("");
  const [pagePostsNextCursor, setPagePostsNextCursor] = useState<string | null>(null);
  const [availablePages, setAvailablePages] = useState<MetaRecoveryPageResource[]>([]);
  const [pagesLoading, setPagesLoading] = useState(false);
  const [pagesNextCursor, setPagesNextCursor] = useState<string | null>(null);
  const [pagesError, setPagesError] = useState("");
  const [primaryText, setPrimaryText] = useState("");
  const [headline, setHeadline] = useState("");
  const [description, setDescription] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [destinationUrl, setDestinationUrl] = useState("");
  const [callToAction, setCallToAction] = useState("");
  const [reconcilingMetaAd, setReconcilingMetaAd] = useState(false);

  // The page never disables retries based on retry count or API eligibility flags.
  // The API still serializes in-flight attempts and prevents duplicate resources.
  const selectedRecoveryPage = availablePages.find((page) => page.id === pageId) ?? null;
  const recoveryProviderSummaries = recovery
    ? [
      ...(recovery.providerSummary ? [recovery.providerSummary] : []),
      ...(recovery.otherProviders ?? []),
    ]
    : [];
  const availableRecoveryProviders = recoveryProviderSummaries.filter(
    (provider) => provider.consumptionStatus === "AVAILABLE",
  );
  const canContinueSavedAiDraft = Boolean(
    recovery?.hasSavedAiDraft
    && recovery.onboardingRunId
    && availableRecoveryProviders.length > 0,
  );
  const retryDisabled = saving;

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("campaignId")?.trim() ?? "";
    setCampaignId(id);
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      setLoading(false);
      return;
    }
    if (!campaignId) {
      setLoading(false);
      setError("A campaign recovery link is required. Open recovery from the saved campaign.");
      return;
    }
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError("");
      try {
        const token = await getToken();
        if (!token) throw new Error("Please sign in again.");
        const response = await fetch(
          `${API_BASE_URL}/api/campaigns/${encodeURIComponent(campaignId)}/recovery`,
          { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, cache: "no-store", signal: controller.signal },
        );
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload.recovery) throw new Error(payload.message || "Unable to load this campaign's recovery details.");
        const value = payload.recovery as RecoveryDetails;
        setRecovery(value);
        setName(value.settings.name);
        setDailyBudget(value.settings.dailyBudgetAmount == null ? "" : String(value.settings.dailyBudgetAmount));
        setLifetimeBudget(value.settings.lifetimeBudgetAmount == null ? "" : String(value.settings.lifetimeBudgetAmount));
        setStartTime(value.settings.startTime ? value.settings.startTime.slice(0, 16) : "");
        setEndTime(value.settings.endTime ? value.settings.endTime.slice(0, 16) : "");
        setBillingEvent(value.settings.billingEvent);
        setTargetingText(JSON.stringify(value.settings.targeting ?? {}, null, 2));
        setCreativeName(value.creativeSettings?.name ?? "");
        setPageId(value.creativeSettings?.pageId ?? "");
        setUseExistingPagePost(Boolean(value.creativeSettings?.existingPostId));
        setExistingPostId(value.creativeSettings?.existingPostId ?? "");
        setPrimaryText(value.creativeSettings?.primaryText ?? "");
        setHeadline(value.creativeSettings?.headline ?? "");
        setDescription(value.creativeSettings?.description ?? "");
        setImageUrl(value.creativeSettings?.imageUrl ?? "");
        setDestinationUrl(value.creativeSettings?.destinationUrl ?? "");
        setCallToAction(value.creativeSettings?.callToAction ?? "");
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Unable to load recovery details.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [campaignId, getToken, isLoaded, isSignedIn]);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || recovery?.failedStep !== "Ad Creative") {
      setAvailablePages([]);
      setPagesNextCursor(null);
      setPagesLoading(false);
      return;
    }
    let active = true;
    setAvailablePages([]);
    setPagesNextCursor(null);
    setPagesLoading(true);
    setPagesError("");
    requestMetaRecoveryPages(getToken)
      .then((result) => {
        if (active) {
          setAvailablePages(result.pages);
          setPagesNextCursor(result.nextCursor);
        }
      })
      .catch((err) => {
        if (active) setPagesError(err instanceof Error ? err.message : "Unable to load connected Facebook Pages.");
      })
      .finally(() => {
        if (active) setPagesLoading(false);
      });
    return () => { active = false; };
  }, [campaignId, recovery?.failedStep, getToken, isLoaded, isSignedIn]);

  async function loadMoreRecoveryPages() {
    if (!pagesNextCursor || pagesLoading) return;
    setPagesLoading(true);
    setPagesError("");
    try {
      const result = await requestMetaRecoveryPages(getToken, pagesNextCursor);
      setAvailablePages((current) => {
        const existingIds = new Set(current.map((page) => page.id));
        return [...current, ...result.pages.filter((page) => !existingIds.has(page.id))];
      });
      setPagesNextCursor(result.nextCursor);
    } catch (err) {
      setPagesError(err instanceof Error ? err.message : "Unable to load more Facebook Pages.");
    } finally {
      setPagesLoading(false);
    }
  }

  useEffect(() => {
    if (!recovery || recovery.failedStep !== "Ad Creative" || !useExistingPagePost || !pageId.trim()) return;
    let active = true;
    setPagePostsLoading(true);
    setPagePostsError("");
    requestMetaRecoveryPagePosts(getToken, pageId.trim())
      .then(result => {
        if (!active) return;
        setPagePosts(result.posts);
        setPagePostsNextCursor(result.nextCursor);
      })
      .catch(err => {
        if (active) setPagePostsError(err instanceof Error ? err.message : "Unable to load Facebook Page posts.");
      })
      .finally(() => {
        if (active) setPagePostsLoading(false);
      });
    return () => { active = false; };
  }, [recovery?.failedStep, useExistingPagePost, pageId, getToken]);

  async function reconcileExistingMetaAd() {
    if (!campaignId || reconcilingMetaAd) return;
    setReconcilingMetaAd(true);
    setError("");
    setNotice("");
    try {
      const token = await getToken();
      if (!token) throw new Error("Please sign in again.");
      const response = await fetch(
        `${API_BASE_URL}/api/campaigns/${encodeURIComponent(campaignId)}/meta/ad/reconcile`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ confirm: true }),
          cache: "no-store",
        },
      );
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.success !== true) throw new Error(payload.message || "Unable to check for the existing Meta Ad.");
      setNotice(payload.message || "Meta Ads Manager was checked.");
      const refreshed = await fetch(`${API_BASE_URL}/api/campaigns/${encodeURIComponent(campaignId)}/recovery`, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, cache: "no-store",
      });
      const refreshedPayload = await refreshed.json().catch(() => ({}));
      if (refreshed.ok && refreshedPayload.recovery) setRecovery(refreshedPayload.recovery as RecoveryDetails);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to reconcile the existing Meta Ad.");
    } finally {
      setReconcilingMetaAd(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!recovery || !campaignId || saving) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const token = await getToken();
      if (!token) throw new Error("Please sign in again.");
      let requestPath = `${API_BASE_URL}/api/campaigns/${encodeURIComponent(campaignId)}/meta/ad-set/retry`;
      let requestBody: Record<string, unknown>;
      if (recovery.failedStep === "Ad Creative" && useExistingPagePost) {
        if (
          recovery.creativeSettings.format.toUpperCase() !== "SINGLE_IMAGE" ||
          recovery.creativeSettings.destinationType.toUpperCase() !== "WEBSITE" ||
          !existingPostId.startsWith(pageId.trim() + "_")
        ) {
          throw new Error("Choose a published post belonging to the saved Facebook Page. Existing Page posts currently support Website Single Image creatives.");
        }
      }
      if (recovery.failedStep === "Ad") {
        requestPath = `${API_BASE_URL}/api/campaigns/${encodeURIComponent(campaignId)}/meta/ad/retry`;
        requestBody = { confirm: true };
      } else if (recovery.failedStep === "Ad Set") {
        for (const bucket of ["geo_locations", "excluded_geo_locations"] as const) {
          for (const city of metaRecoveryCityTargets[bucket]) {
            if (city.radius === null && city.distanceUnit === null) continue;
            if (city.radius === null || city.distanceUnit === null) {
              throw new Error((bucket === "geo_locations" ? "Included" : "Excluded") + " city " + city.key + " needs both a radius and distance unit.");
            }
            const radiusError = getMetaCityRadiusError(city.radius, city.distanceUnit, (bucket === "geo_locations" ? "Included" : "Excluded") + " city radius");
            if (radiusError) throw new Error(radiusError + " (city key " + city.key + ").");
          }
        }
        let targeting: Record<string, unknown>;
        try {
          const parsed = JSON.parse(targetingText);
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
          targeting = parsed as Record<string, unknown>;
        } catch {
          throw new Error("Targeting settings are invalid. Open Advanced settings and correct the targeting object.");
        }
        const adSet: Record<string, unknown> = {
          name: name.trim(),
          targeting,
          ...(billingEvent ? { billing_event: billingEvent } : {}),
          ...(recovery.settings.budgetLevel === "AD_SET" && dailyBudget.trim() ? { dailyBudgetAmount: Number(dailyBudget) } : {}),
          ...(recovery.settings.budgetLevel === "AD_SET" && lifetimeBudget.trim() ? { lifetimeBudgetAmount: Number(lifetimeBudget) } : {}),
          ...(startTime ? { startTime: new Date(startTime).toISOString() } : {}),
          ...(endTime ? { endTime: new Date(endTime).toISOString() } : {}),
        };
        requestBody = { confirm: true, adSet };
      } else if (recovery.failedStep === "Ad Creative") {
        const selectedPage = availablePages.find((page) => page.id === pageId.trim());
        if (!selectedPage) {
          throw new Error("Choose a Facebook Page currently returned by your connected Meta account. AdSyntra will not submit an unverified Page ID.");
        }
        const verifiedInstagramActorId = selectedPage.instagram_business_account?.id?.trim() ?? "";
        requestPath = `${API_BASE_URL}/api/campaigns/${encodeURIComponent(campaignId)}/meta/creative/retry`;
        requestBody = {
          confirm: true,
          creative: {
            ...(creativeName.trim() ? { name: creativeName.trim() } : {}),
            pageId: selectedPage.id,
            instagramActorId: verifiedInstagramActorId,
            existingPostId: useExistingPagePost ? existingPostId : "",

            ...(!useExistingPagePost && primaryText.trim() ? { primaryText: primaryText.trim() } : {}),
            ...(!useExistingPagePost && headline.trim() ? { headline: headline.trim() } : {}),
            ...(!useExistingPagePost && description.trim() ? { description: description.trim() } : {}),
            ...(!useExistingPagePost && imageUrl.trim() ? { imageUrl: imageUrl.trim() } : {}),
            ...(!useExistingPagePost && destinationUrl.trim() ? { destinationUrl: destinationUrl.trim() } : {}),
            ...(callToAction.trim() ? { callToAction: callToAction.trim() } : {}),
          },
        };
      } else {
        throw new Error("This recovery step cannot be retried automatically. Refresh campaign recovery and review the provider inventory.");
      }
      const response = await fetch(requestPath, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(requestBody),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "The selected Meta resource could not be created. Review the settings and try again.");
      setNotice(payload.message || "The failed Meta resource was created under the existing campaign.");
      const refreshed = await fetch(`${API_BASE_URL}/api/campaigns/${encodeURIComponent(campaignId)}/recovery`, {
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, cache: "no-store",
      });
      const refreshedPayload = await refreshed.json().catch(() => ({}));
      if (refreshed.ok && refreshedPayload.recovery) {
        setRecovery(refreshedPayload.recovery as RecoveryDetails);
      } else {
        setRecovery(current => current ? { ...current, retryAllowed: false, status: "partial" } : current);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "The recovery attempt failed.");
      try {
        const token = await getToken();
        if (token) {
          const response = await fetch(`${API_BASE_URL}/api/campaigns/${encodeURIComponent(campaignId)}/recovery`, {
            headers: { Authorization: `Bearer ${token}` }, cache: "no-store",
          });
          const payload = await response.json().catch(() => ({}));
          if (response.ok && payload.recovery) setRecovery(payload.recovery as RecoveryDetails);
        }
      } catch { /* Keep the original retry error visible. */ }
    } finally {
      setSaving(false);
    }
  }

  if (!isLoaded || loading) {
    return <main className="min-h-screen bg-slate-50 p-8"><div className="mx-auto max-w-3xl rounded-2xl bg-white p-8 text-sm text-slate-600">Loading campaign recovery…</div></main>;
  }
  if (!isSignedIn) {
    return <main className="min-h-screen bg-slate-50 p-8"><div className="mx-auto max-w-3xl rounded-2xl bg-white p-8">Please sign in to recover this campaign.</div></main>;
  }
  if (error && !recovery) {
    return <main className="min-h-screen bg-slate-50 p-8"><div className="mx-auto max-w-3xl space-y-4 rounded-2xl bg-white p-8"><h1 className="text-xl font-bold text-slate-900">Campaign recovery unavailable</h1><p className="text-sm text-red-700">{error}</p><a className="font-semibold text-blue-700 underline" href="/dashboard/campaigns">Back to campaigns</a></div></main>;
  }
  if (!recovery) return null;

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <header>
          <a href="/dashboard/campaigns" className="text-sm font-semibold text-blue-700 hover:underline">← Back to campaigns</a>
          <p className="mt-5 text-xs font-bold uppercase tracking-wider text-blue-700">Campaign recovery & resource review</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">Campaign Recovery</h1>
          <p className="mt-2 text-sm text-slate-600">{recovery.campaignName}</p>
        </header>

        <section className={recovery.failedStep === "Complete" && !(recovery.otherProviders ?? []).some((provider) => provider.needsAttention)
          ? "rounded-2xl border border-emerald-200 bg-emerald-50 p-5"
          : "rounded-2xl border border-amber-200 bg-amber-50 p-5"}>
          <p className={recovery.failedStep === "Complete" && !(recovery.otherProviders ?? []).some((provider) => provider.needsAttention)
            ? "text-sm font-bold text-emerald-900"
            : "text-sm font-bold text-amber-900"}>
            {recovery.platformLabel} — {recovery.failedStep}
          </p>
          <p className={recovery.failedStep === "Complete" && !(recovery.otherProviders ?? []).some((provider) => provider.needsAttention)
            ? "mt-2 text-sm leading-6 text-emerald-900"
            : "mt-2 text-sm leading-6 text-amber-900"}>{recovery.message}</p>
          {recovery.provider !== "googleAds" && recovery.failedStep !== "Complete" && (
            <>
              <p className="mt-3 text-xs text-amber-800">Recovery attempts used: {recovery.retryCount}. Retry-count restriction is temporarily disabled.</p>
              <p role="status" className="mt-2 text-sm text-amber-900">Each retry is limited to the next missing Meta resource. The API rechecks saved IDs and prevents recreating recorded resources.</p>
            </>
          )}
        </section>

        {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</div>}
        {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

        {Boolean(recovery.providerSummary || recovery.otherProviders?.length) && (
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-bold text-slate-900">Provider resource inventory</h2>
            {[...(recovery.providerSummary ? [recovery.providerSummary] : []), ...(recovery.otherProviders ?? [])].map((provider) => {
              const isComplete = provider.creationStatus.toLowerCase() === "created";
              const isGoogle = provider.provider === "googleAds";
              return (
                <div key={provider.provider} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">{provider.platformLabel}</p>
                    <span className={isComplete
                      ? "rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800"
                      : provider.needsAttention
                        ? "rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900"
                        : "rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700"}>
                      {provider.creationStatus.replaceAll("_", " ")}
                    </span>
                  </div>
                  {provider.accountId && <p className="mt-2 text-xs text-slate-600">Selected account: <span className="font-mono">{provider.accountId}</span></p>}
                  <p className="mt-1 text-xs text-slate-600">
                    Creation status: <span className="font-semibold">{provider.creationStatus.replaceAll("_", " ")}</span>
                    {" · "}Delivery status: <span className="font-semibold">{provider.deliveryStatus.replaceAll("_", " ")}</span>
                    {provider.consumptionStatus ? (
                      <>{" · "}AI draft status: <span className="font-semibold">{provider.consumptionStatus.replaceAll("_", " ")}</span></>
                    ) : null}
                  </p>
                  {provider.providerCampaignId && <p className="mt-1 text-xs text-slate-600">Campaign ID: <span className="font-mono">{provider.providerCampaignId}</span></p>}
                  {provider.providerCampaignResourceName && <p className="mt-1 break-all text-xs text-slate-600">Campaign resource: <span className="font-mono">{provider.providerCampaignResourceName}</span></p>}
                  {provider.lastError && <p className="mt-2 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900">{provider.lastError}</p>}
                  {provider.resources.length > 0 ? (
                    <div className="mt-3 space-y-1">
                      <p className="text-xs font-semibold text-slate-700">Resources recorded by AdSyntra</p>
                      {provider.resources.map((resource, index) => (
                        <div key={provider.provider + ":" + resource.resourceType + ":" + resource.resourceId + ":" + index} className="break-all text-xs text-slate-600">
                          <span className="font-semibold">{resource.resourceType}:</span> <span className="font-mono">{resource.resourceId}</span>
                        </div>
                      ))}
                    </div>
                  ) : <p className="mt-2 text-xs text-slate-500">No provider resource IDs are recorded in this campaign record.</p>}
                  {isGoogle && provider.needsAttention && (
                    <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                      Google Ads recovery is read-only here. AdSyntra will not replay the original request or create a second Google campaign. Compare this inventory with the exact Google Ads account before taking another action.
                    </p>
                  )}
                </div>
              );
            })}
            {canContinueSavedAiDraft && (
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
                <p className="text-xs leading-5 text-blue-900">
                  These provider branches are still available in the saved AI draft: {availableRecoveryProviders.map((provider) => provider.platformLabel).join(", ")}. Continue once to submit only the eligible branches; successful or partially created resources remain protected.
                </p>
                <a
                  href={`/dashboard/campaigns/new?aiDraftRunId=${encodeURIComponent(recovery.onboardingRunId!)}`}
                  className="mt-3 inline-flex rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  Continue available providers
                </a>
              </div>
            )}
          </section>
        )}

        {recovery.provider === "googleAds" ? (
          <section className="space-y-3 rounded-2xl border border-amber-200 bg-white p-6">
            <h2 className="text-lg font-bold text-slate-900">
              {recovery.failedStep === "Complete"
                ? "Google Ads campaign complete"
                : recovery.failedStep === "Safe to resume"
                  ? "Google Ads request rejected before resource creation"
                  : recovery.failedStep === "Validation complete"
                    ? "Google Ads validation complete"
                    : "Google Ads manual reconciliation required"}
            </h2>
            <p className="text-sm leading-6 text-slate-600">
              {recovery.failedStep === "Safe to resume"
                ? canContinueSavedAiDraft
                  ? "No Google Ads provider resources are recorded for this failed request. Continue the saved AI draft using the button in the provider inventory above; AdSyntra will submit only the branches still marked AVAILABLE."
                  : "No Google Ads provider resources are recorded for this failed request. This recovery record has no resumable AI draft. Start a separate campaign after correcting the settings; do not replay this saved request."
                : recovery.failedStep === "Validation complete"
                  ? "Validation did not create a Google Ads campaign. Return to the builder and submit a confirmed Live request when ready."
                  : recovery.failedStep === "Complete"
                    ? "Google Ads creation is recorded as complete. No retry or replay is required."
                    : "This recovery screen does not retry Google Ads. Use the resource inventory above to compare with Google Ads Manager. Do not submit the same campaign request again while a creation outcome is uncertain."}
            </p>
            <div className="flex flex-wrap gap-2">
              <a href="/dashboard/campaigns" className="inline-flex rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Back to campaigns</a>
              {recovery.failedStep === "Complete" && (
                <a href="/dashboard/campaigns/new" className="inline-flex rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Create another campaign</a>
              )}
              {!canContinueSavedAiDraft && recovery.failedStep === "Safe to resume" && (
                <a href="/dashboard/campaigns/start" className="inline-flex rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Start a separate campaign</a>
              )}
            </div>
          </section>
        ) : recovery.failedStep === "Needs reconciliation" ? (
          <section className="rounded-2xl border border-amber-200 bg-white p-6">
            <h2 className="font-bold text-slate-900">Resource IDs need reconciliation</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">The saved resource inventory is inconsistent. AdSyntra has disabled retry actions. Verify the Campaign, Ad Set, Creative and Ad in Meta Ads Manager before attempting another operation.</p>
          </section>
        ) : recovery.failedStep === "Campaign setup" ? (
          <section className="space-y-3 rounded-2xl border border-amber-200 bg-white p-6">
            <h2 className="text-lg font-bold text-slate-900">Provider Campaign was not created</h2>
            <p className="text-sm leading-6 text-slate-600">
              No Meta Campaign ID is recorded, so Ad Set, Creative and Ad retry endpoints cannot run safely. {canContinueSavedAiDraft
                ? "Continue the available provider branches from the saved AI draft using the action above."
                : "This campaign has no resumable AI draft. Start a separate campaign after correcting the provider settings."}
            </p>
            {!canContinueSavedAiDraft && (
              <a href="/dashboard/campaigns/start" className="inline-flex rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">
                Start a separate campaign
              </a>
            )}
          </section>
        ) : recovery.failedStep === "Ad Set" ? (
          <form onSubmit={submit} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Review Ad Set settings</h2>
              <p className="mt-1 text-sm text-slate-600">Only the missing Ad Set will be retried. Your existing Meta campaign will be reused.</p>
            </div>
            <label className="block text-sm font-semibold text-slate-700">Ad Set name
              <input value={name} onChange={e => setName(e.target.value)} required className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" />
            </label>
            {recovery.settings.budgetLevel === "AD_SET" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-semibold text-slate-700">Daily budget
                  <input type="number" min="0.01" step="0.01" value={dailyBudget} onChange={e => setDailyBudget(e.target.value)} placeholder="Keep saved budget" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" />
                </label>
                <label className="block text-sm font-semibold text-slate-700">Lifetime budget
                  <input type="number" min="0.01" step="0.01" value={lifetimeBudget} onChange={e => setLifetimeBudget(e.target.value)} placeholder="Keep saved budget" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" />
                </label>
              </div>
            ) : (
              <p className="rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">This campaign uses a campaign-level budget. The existing campaign budget is preserved while the missing Ad Set is recovered.</p>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-semibold text-slate-700">Start time
                <input type="datetime-local" value={startTime} onChange={e => setStartTime(e.target.value)} className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" />
              </label>
              <label className="block text-sm font-semibold text-slate-700">End time
                <input type="datetime-local" value={endTime} onChange={e => setEndTime(e.target.value)} className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" />
              </label>
            </div>
            <label className="block text-sm font-semibold text-slate-700">Billing event
              <select value={billingEvent} onChange={e => setBillingEvent(e.target.value)} className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal">
                {recovery.availableBillingEvents.map(event => <option key={event} value={event}>{event.replace(/_/g, " ")}</option>)}
              </select>
            </label>
            {(metaRecoveryCityTargets.geo_locations.length > 0 || metaRecoveryCityTargets.excluded_geo_locations.length > 0) && (
              <section className="rounded-xl border border-blue-200 bg-blue-50/50 p-4">
                <h3 className="text-sm font-bold text-slate-900">Review city radius targeting</h3>
                <p className="mt-1 text-xs leading-5 text-slate-600">Meta city targets accept 17–80 km or 10–50 miles. Adjust only the radius/unit below; city keys and all other targeting settings are preserved.</p>
                {(["geo_locations", "excluded_geo_locations"] as const).map((bucket) => {
                  const cities = metaRecoveryCityTargets[bucket];
                  if (!cities.length) return null;
                  const label = bucket === "geo_locations" ? "Included cities" : "Excluded cities";
                  return (
                    <div key={bucket} className="mt-4 space-y-3">
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-600">{label}</p>
                      {cities.map((city, index) => {
                        const unit = city.distanceUnit ?? "kilometer";
                        const bounds = getMetaCityRadiusBounds(unit);
                        const radiusError = city.radius === null && city.distanceUnit === null
                          ? null
                          : city.radius === null
                            ? "Choose a radius value before saving a distance unit."
                            : city.distanceUnit === null
                              ? "Choose kilometers or miles for this saved radius."
                              : getMetaCityRadiusError(city.radius, city.distanceUnit);
                        return (
                          <div key={bucket + ":" + city.key + ":" + index} className="grid gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-[minmax(0,1fr)_120px_140px] sm:items-end">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-slate-800">{city.key}</p>
                              <p className="text-[11px] text-slate-500">Meta city location key</p>
                            </div>
                            <label className="block text-xs font-semibold text-slate-700">Radius
                              <input type="number" min={bounds.min} max={bounds.max} step="0.1" value={city.radius ?? ""}
                                onChange={(event) => updateRecoveryCityTarget(bucket, index, { radius: event.target.value || null, distanceUnit: unit })}
                                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm font-normal" />
                            </label>
                            <label className="block text-xs font-semibold text-slate-700">Unit
                              <select value={unit} disabled={city.radius === null}
                                onChange={(event) => {
                                  const nextUnit = event.target.value as MetaCityDistanceUnit;
                                  updateRecoveryCityTarget(bucket, index, {
                                    radius: city.radius === null ? null : convertMetaCityRadiusUnit(city.radius, unit, nextUnit),
                                    distanceUnit: nextUnit,
                                  });
                                }}
                                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm font-normal">
                                <option value="kilometer">Kilometers</option>
                                <option value="mile">Miles</option>
                              </select>
                            </label>
                            {radiusError && <p className="sm:col-span-3 text-[11px] text-rose-700">{radiusError}</p>}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </section>
            )}
            <div className="rounded-xl border border-slate-200 p-4">
              <button type="button" onClick={() => setShowAdvanced(value => !value)} className="text-sm font-semibold text-slate-700">{showAdvanced ? "Hide" : "Show"} advanced targeting settings</button>
              {showAdvanced && <div className="mt-3"><p className="mb-2 text-xs text-slate-500">Edit the saved Meta targeting object only if required. The existing campaign itself will not be recreated.</p><textarea value={targetingText} onChange={e => setTargetingText(e.target.value)} rows={9} spellCheck={false} className="w-full rounded-lg border border-slate-300 bg-slate-950 p-3 font-mono text-xs text-green-200" /></div>}
            </div>
            <button type="submit" disabled={saving || !recovery.retryAllowed} title={!recovery.retryAllowed ? "The saved resource inventory is not safe to retry. Refresh recovery or reconcile the provider result first." : undefined} className="w-full rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50">
              {saving ? "Retrying Ad Set…" : "Save settings & retry Ad Set"}
            </button>
            <p className="text-xs text-slate-500">Retries are not limited by count. Already-created Meta resources are not recreated, and concurrent retries are serialized.</p>
          </form>
        ) : recovery.failedStep === "Ad Creative" ? (
          <form onSubmit={submit} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Review Ad Creative settings</h2>
              <p className="mt-1 text-sm text-slate-600">Only the missing creative will be retried. The existing Meta Campaign and Ad Set will be reused.</p>
            </div>
            <label className="block text-sm font-semibold text-slate-700">Creative name<input value={creativeName} onChange={e => setCreativeName(e.target.value)} className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
            <label className="block text-sm font-semibold text-slate-700">Facebook Page
              <select
                value={pageId}
                onChange={event => {
                  setPageId(event.target.value);
                  setExistingPostId("");
                  setPagePosts([]);
                  setPagePostsNextCursor(null);
                }}
                required
                disabled={pagesLoading}
                className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal"
              >
                <option value="">Select a Facebook Page verified by Meta</option>
                {pageId && !availablePages.some(page => page.id === pageId) && (
                  <option value={pageId}>Previously saved Page ({pageId}) — not returned by Meta</option>
                )}
                {availablePages.map(page => (
                  <option key={page.id} value={page.id}>
                    {(page.name || "Facebook Page") + " · " + page.id}
                  </option>
                ))}
              </select>
            </label>
            {pagesNextCursor && (
              <button type="button" onClick={() => void loadMoreRecoveryPages()} disabled={pagesLoading} className="text-xs font-semibold text-blue-700 underline disabled:opacity-50">
                {pagesLoading ? "Loading Pages…" : "Load more Facebook Pages"}
              </button>
            )}
            {pagesLoading && <p className="text-xs text-slate-500">Checking Facebook Pages and their linked Instagram accounts…</p>}
            {pagesError && <p role="alert" className="text-xs text-red-700">{pagesError}</p>}
            {(() => {
              const selectedPage = availablePages.find(page => page.id === pageId);
              const instagram = selectedPage?.instagram_business_account;
              return selectedPage && instagram?.id
                ? <div className="space-y-2">
                    <p className="rounded-lg bg-emerald-50 p-3 text-xs leading-5 text-emerald-800">Verified linked Instagram identity: {instagram.username ? "@" + instagram.username + " · " : ""}{instagram.id}. This provider-returned ID will be used for the retry.</p>
                    {recovery.creativeSettings.instagramActorId && recovery.creativeSettings.instagramActorId !== instagram.id && (
                      <p className="rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-800">The saved Instagram ID does not match the identity currently linked to this Page. AdSyntra will use the verified Page-linked ID above instead.</p>
                    )}
                  </div>
                : selectedPage
                  ? <p className="rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-800">Meta did not return a linked Instagram professional account for this Page. If the selected placements require Instagram, connect an eligible Instagram professional account to this Page before retrying.</p>
                  : <p className="text-xs text-slate-500">Select a Page returned by Meta. AdSyntra will use only the Instagram identity linked to that Page.</p>;
            })()}

            <section className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <label className="flex items-start gap-3 text-sm font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={useExistingPagePost}
                  disabled={recovery.creativeSettings.format.toUpperCase() !== "SINGLE_IMAGE" || recovery.creativeSettings.destinationType.toUpperCase() !== "WEBSITE" || !pageId.trim()}
                  onChange={event => {
                    setUseExistingPagePost(event.target.checked);
                    setExistingPostId("");
                    setPagePosts([]);
                    setPagePostsNextCursor(null);
                    setPagePostsError("");
                  }}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300"
                />
                <span>Use an existing published Facebook Page post</span>
              </label>
              <p className="mt-2 text-xs leading-5 text-slate-600">
                Meta will use the selected post's published copy, image and destination. This is available for Single Image + Website creatives.
              </p>
              {useExistingPagePost && (
                <div className="mt-3 space-y-2">
                  <label className="block text-sm font-semibold text-slate-700">Published Page post *</label>
                  <select
                    value={existingPostId}
                    onChange={e => setExistingPostId(e.target.value)}
                    disabled={pagePostsLoading || !pagePosts.length}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                  >
                    <option value="">{pagePostsLoading ? "Loading Page posts..." : pagePosts.length ? "Select a published post" : "No Page posts loaded"}</option>
                    {existingPostId && !pagePosts.some(post => post.id === existingPostId) && (
                      <option value={existingPostId}>Previously selected Page post (not in the latest results)</option>
                    )}
                    {pagePosts.map(post => (
                      <option key={post.id} value={post.id}>
                        {post.createdTime ? new Date(post.createdTime).toLocaleString() : "Date unavailable"} · {post.message.replace(/\s+/g, " ").slice(0, 100) || "Post without text"}
                      </option>
                    ))}
                  </select>
                  {pagePostsError && <p role="alert" className="text-xs text-red-700">{pagePostsError}</p>}
                  {existingPostId && pagePosts.find(post => post.id === existingPostId)?.permalinkUrl && (
                    <a
                      href={pagePosts.find(post => post.id === existingPostId)!.permalinkUrl!}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      View original Facebook post
                    </a>
                  )}
                  {pagePostsNextCursor && (
                    <button
                      type="button"
                      disabled={pagePostsLoading}
                      onClick={async () => {
                        setPagePostsLoading(true);
                        setPagePostsError("");
                        try {
                          const result = await requestMetaRecoveryPagePosts(getToken, pageId, pagePostsNextCursor ?? undefined);
                          setPagePosts(current => [...current, ...result.posts.filter(post => !current.some(item => item.id === post.id))]);
                          setPagePostsNextCursor(result.nextCursor);
                        } catch (err) {
                          setPagePostsError(err instanceof Error ? err.message : "Unable to load more Page posts.");
                        } finally {
                          setPagePostsLoading(false);
                        }
                      }}
                      className="text-xs font-semibold text-blue-700 disabled:opacity-50"
                    >
                      {pagePostsLoading ? "Loading..." : "Load more Page posts"}
                    </button>
                  )}
                </div>
              )}
            </section>

            <label className="block text-sm font-semibold text-slate-700">Primary text<textarea value={primaryText} onChange={e => setPrimaryText(e.target.value)} required={!useExistingPagePost} disabled={useExistingPagePost} rows={3} className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
            <label className="block text-sm font-semibold text-slate-700">Headline<input value={headline} onChange={e => setHeadline(e.target.value)} required={!useExistingPagePost} disabled={useExistingPagePost} className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
            <label className="block text-sm font-semibold text-slate-700">Description<input value={description} onChange={e => setDescription(e.target.value)} disabled={useExistingPagePost} className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
            <label className="block text-sm font-semibold text-slate-700">Image URL<input type="url" value={imageUrl} onChange={e => setImageUrl(e.target.value)} disabled={useExistingPagePost} className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
            <label className="block text-sm font-semibold text-slate-700">Destination URL<input type="url" value={destinationUrl} onChange={e => setDestinationUrl(e.target.value)} disabled={useExistingPagePost} className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
            <label className="block text-sm font-semibold text-slate-700">Call to action<input value={callToAction} onChange={e => setCallToAction(e.target.value)} disabled={useExistingPagePost} placeholder="LEARN_MORE" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal" /></label>
            <button type="submit" disabled={retryDisabled || pagesLoading || !selectedRecoveryPage || !recovery.retryAllowed} aria-disabled={retryDisabled || pagesLoading || !selectedRecoveryPage || !recovery.retryAllowed} title={!selectedRecoveryPage ? "Select a Facebook Page returned by Meta before retrying." : !recovery.retryAllowed ? "Refresh campaign recovery to confirm the Creative is still missing." : retryDisabled ? "A retry request is already being submitted." : undefined} className="w-full rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-400 disabled:text-slate-100 disabled:opacity-100">{saving ? "Retrying Creative…" : "Save settings & retry Ad Creative"}</button>
            <p className="text-xs text-slate-500">Retries are not limited by count. Already-created Meta resources are not recreated, and concurrent retries are serialized.</p>
          </form>
        ) : recovery.failedStep === "Ad" ? (
          <form onSubmit={submit} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Create the Meta Ad</h2>
              <p className="mt-1 text-sm text-slate-600">
                The Campaign, Ad Set and Ad Creative are already saved. This step creates only the missing Ad and reuses those saved Meta IDs.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
              <p><strong>Ad name:</strong> Saved campaign Ad name</p>
              <p className="mt-1">If you already created this Ad manually in Meta Ads Manager, check and link that existing Ad first. This check is read-only and never creates, edits or activates a Meta resource.</p>
            </div>
            <button type="button" onClick={() => void reconcileExistingMetaAd()} disabled={saving || reconcilingMetaAd} className="w-full rounded-xl border border-blue-300 bg-white px-5 py-3 text-sm font-bold text-blue-800 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50">
              {reconcilingMetaAd ? "Checking Meta Ads Manager…" : "I already created the Ad — Find and link it"}
            </button>
            <button type="submit" disabled={saving || !recovery.retryAllowed} title={!recovery.retryAllowed ? "The saved resource inventory is not safe to retry. Use the read-only reconciliation step first." : undefined} className="w-full rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50">
              {saving ? "Creating Meta Ad…" : "Create Ad using existing Creative"}
            </button>
            <p className="text-xs text-slate-500">Only the missing Ad is created. The saved Campaign, Ad Set and Creative are reused.</p>
          </form>
        ) : recovery.failedStep === "Complete" ? (
          (() => {
            const otherNeedsAttention = (recovery.otherProviders ?? []).some((provider) => provider.needsAttention);
            return (
              <section className={otherNeedsAttention
                ? "space-y-4 rounded-2xl border border-amber-200 bg-white p-6"
                : "space-y-4 rounded-2xl border border-emerald-200 bg-white p-6"}>
                <div>
                  <h2 className={otherNeedsAttention ? "text-lg font-bold text-amber-900" : "text-lg font-bold text-emerald-800"}>
                    {otherNeedsAttention ? "Meta setup complete — another provider needs attention" : "Meta campaign setup complete"}
                  </h2>
                  <p className="mt-2 text-sm text-slate-600">
                    {otherNeedsAttention
                      ? "The Meta Campaign, Ad Set, Ad Creative and Ad are saved and remain protected. Review the other provider in the resource inventory above before taking another action."
                      : "The Campaign, Ad Set, Ad Creative and Ad have all been saved successfully. Current Meta delivery status: " + (recovery.providerSummary?.deliveryStatus ?? "UNKNOWN") + "."}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a href="/dashboard/campaigns" className="inline-flex rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700">Back to campaigns</a>
                  <a href="/dashboard/campaigns/new" className="inline-flex rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Create another campaign</a>
                </div>
              </section>
            );
          })()
        ) : (
          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="font-bold text-slate-900">This recovery step needs review</h2>
            <p className="mt-2 text-sm text-slate-600">The failed resource could not be identified safely. Review the campaign in Ads Manager before attempting another operation.</p>
          </section>
        )}
      </div>
    </main>
  );
}
