"use client";

import Link from "next/link";
import AiProcessingDisclosure from "@/components/ai-processing-disclosure";
import { useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useRef, useState } from "react";
import { listAssets, type LibraryAsset } from "@/lib/asset-library-api";
import { getClientApiBaseUrl } from "@/lib/api-base-url";
import AiCreativeStudio from "./ai-creative-studio";
import type {
  AiCampaignCreativeDraft,
  AiCampaignCreativeGeneration,
} from "./ai-creative-studio.types";

const API_BASE_URL = getClientApiBaseUrl();

interface BusinessProfile {
  businessName: string;
  industry?: { code?: string; label?: string };
  businessModel?: string;
  websiteUrl?: string;
  currency?: string;
  countryCode?: string;
  timezone?: string;
  brandName?: string;
  productPriceRange?: string;
  monthlyAdBudget?: number;
  targetLocations?: string[];
  preferredLanguages?: string[];
  serviceAreas?: string[];
  address?: { locality?: string; administrativeArea?: string; countryCode?: string };
  landingPageUrl?: string;
  competitorWebsites?: string[];
  description?: string;
  marketingContext?: {
    productOrService?: string;
    targetCustomer?: string;
    differentiator?: string;
    workflow?: string;
  };
}

interface Blueprint {
  schemaVersion: string;
  status: "READY_FOR_REVIEW" | "NEEDS_USER_INPUT" | "INSUFFICIENT_EVIDENCE";
  businessProfile: {
    industry?: { name?: string; confidence?: number };
    offerings?: Array<{ name: string; type?: string; summary?: string; priceText?: string | null }>;
    valueProposition?: string;
    differentiators?: string[];
    customerProblems?: string[];
  };
  research: {
    status: "COMPLETE" | "PARTIAL" | "UNAVAILABLE";
    limitations?: string[];
    sources?: Array<{ id: string; kind: string; title: string | null }>;
  };
  strategy: {
    primaryGoal: string;
    primaryGoalRationale?: string;
    primaryGoalEvidenceIds?: string[];
    funnelStage?: string;
    summary: string;
    recommendedChannels?: Array<{ provider: string; priority: number; rationale: string }>;
    audiences?: Array<{ name: string; description: string; confidence?: number }>;
    keywordThemes?: string[];
    confidence?: number;
  };
  targeting: {
    geoStatus: string;
    includedLocations?: Array<{ name: string }>;
    languageCodes?: string[];
    notes?: string[];
  };
  messaging: {
    tone?: string;
    angles?: string[];
    headlines?: string[];
    longHeadlines?: string[];
    primaryTexts?: string[];
    descriptions?: string[];
    callToActionSuggestions?: string[];
  };
  planningForecast?: {
    periodDays: number;
    monthlyBudgetAmount: number | null;
    currencyCode: string | null;
    providerEstimates: Record<"googleAds" | "metaAds", {
      status: string;
      budgetSharePercent: number;
      impressions: { minimum: number | null; maximum: number | null };
      reach: { minimum: number | null; maximum: number | null };
      frequency: { minimum: number | null; maximum: number | null };
      confidence: number;
      assumptions: string[];
      limitations: string[];
    }>;
  };
  campaignDefaults: {
    campaignName: string;
    dailyBudgetMinor: number | null;
    currencyCode: string | null;
    budgetStatus: string;
    startDate: string | null;
    endDate: string | null;
  };
  providerRecommendations: {
    googleAds?: { recommended: boolean; campaignType?: string; rationale?: string; optimizationIntent?: string };
    metaAds?: { recommended: boolean; objective?: string; rationale?: string; optimizationIntent?: string };
  };
  review: {
    readiness: string;
    blockingQuestions?: Array<{ fieldPath: string; question: string; reason: string; blocking: boolean }>;
    warnings?: string[];
    requiredConfirmations?: string[];
  };
}

interface ProviderDraftFieldView {
  path: string;
  label: string;
  resource: string;
  requirement: string;
  state: string;
  value: string | number | boolean | string[] | null;
  required: boolean;
  blocking: boolean;
  editable: boolean;
  source?: "AI_BLUEPRINT" | "BUSINESS_PROFILE" | "USER_INPUT" | "PROVIDER_REGISTRY" | "ACCOUNT_LOOKUP" | "SYSTEM_DEFAULT" | "NONE";
  evidenceIds?: string[];
  options?: Array<{ value: string; label: string }>;
  constraints?: { minItems?: number; maxItems?: number; minLength?: number; maxLength?: number; minValue?: number; maxValue?: number; acceptedValues?: string[]; note?: string };
  requiresConfirmation?: boolean;
  validationMessages?: string[];
  note?: string;
}
interface ProviderDraftView {
  status: string;
  label?: string | null;
  campaignType?: string | null;
  apiVersion: string;
  resourceHierarchy: string[];
  fields: ProviderDraftFieldView[];
  readiness?: {
    state: string;
    canRunProviderValidation: boolean;
    canCreateCampaign: false;
    blockingFieldPaths: string[];
    lookupPendingFieldPaths: string[];
    confirmationFieldPaths: string[];
  };
  reasons: string[];
  liveCreateScope: string;
  providerMutationAllowed: false;
}
interface DraftEnvelope {
  blueprint: Blueprint;
  capabilityResolution?: {
    registryVersion?: string;
    providers?: Record<string, { status?: string; label?: string | null; reasons?: string[] }>;
  };
  providerDrafts?: {
    contractVersion: string;
    registryVersion: string;
    providers: Record<string, ProviderDraftView>;
  };
  metadata?: {
    model?: string;
    generatedAt?: string;
    researchStatus?: string;
    researchLimitations?: string[];
  };
  aiCreative?: AiCampaignCreativeDraft;
  creativeGeneration?: AiCampaignCreativeGeneration;
}

interface BusinessProfileResponse {
  success?: boolean;
  profile?: BusinessProfile | null;
  message?: string;
}
interface OnboardingRunResponse {
  success?: boolean;
  run?: {
    mode?: string;
    status?: string;
    primaryGoal?: string;
    selectedProviders?: string[];
    aiCampaignDraft?: DraftEnvelope | null;
    aiCampaignDraftRetry?: {
      status?: "GENERATING" | "FAILED" | "SUCCEEDED";
      requestId?: string;
      lastError?: string | null;
    };
  } | null;
  message?: string;
}
interface DraftResponse {
  success?: boolean;
  draft?: DraftEnvelope;
  message?: string;
  code?: string;
  retryInProgress?: boolean;
}

function labelProvider(provider: string): string {
  return provider === "googleAds" ? "Google Ads" : provider === "metaAds" ? "Meta Ads" : provider;
}
function statusLabel(status?: string): string {
  return (status ?? "UNKNOWN").replaceAll("_", " ").toLowerCase().replace(/^./, (value) => value.toUpperCase());
}
function formatEstimateRange(range: { minimum: number | null; maximum: number | null }, suffix = ""): string {
  if (range.minimum === null || range.maximum === null) return "Not estimated";
  const formatter = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });
  return formatter.format(range.minimum) + suffix + " – " + formatter.format(range.maximum) + suffix;
}

function formatPlanningBudget(amount: number | null, currency: string | null): string {
  if (amount === null) return "Not supplied";
  if (!currency || !/^[A-Z]{3}$/.test(currency)) {
    return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(amount);
  }
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
  } catch {
    return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(amount) + " " + currency;
  }
}
function providerFieldSourceLabel(source?: ProviderDraftFieldView["source"]): string {
  switch (source) {
    case "AI_BLUEPRINT": return "AI recommendation";
    case "BUSINESS_PROFILE": return "Business Profile";
    case "USER_INPUT": return "Your input";
    case "PROVIDER_REGISTRY": return "Provider rules";
    case "ACCOUNT_LOOKUP": return "Connected account data";
    case "SYSTEM_DEFAULT": return "AdSyntra default";
    default: return "Needs input";
  }
}
function providerFieldValueLabel(field: ProviderDraftFieldView, accountCurrency?: string): string {
  if (field.value === null) {
    return field.state === "NOT_APPLICABLE" ? "Not applicable" : "Not provided";
  }
  if (typeof field.value === "boolean") return field.value ? "Yes" : "No";
  if (
    typeof field.value === "number" &&
    field.resource === "BUDGET" &&
    /amount/i.test(field.path) &&
    accountCurrency &&
    /^[A-Z]{3}$/i.test(accountCurrency)
  ) {
    try {
      return new Intl.NumberFormat(accountCurrency.toUpperCase() === "INR" ? "en-IN" : "en-US", {
        style: "currency",
        currency: accountCurrency.toUpperCase(),
        maximumFractionDigits: 2,
      }).format(field.value);
    } catch {
      return field.value.toLocaleString();
    }
  }
  const formatValue = (value: string | number) => {
    const rawValue = String(value);
    if (field.path.toLowerCase().includes("currencycode")) return rawValue.toUpperCase();
    const option = field.options?.find((item) => item.value === rawValue);
    if (option) return option.label;
    return typeof value === "string" && /^[A-Z0-9_]+$/.test(value)
      ? statusLabel(value)
      : rawValue;
  };
  if (Array.isArray(field.value)) {
    return field.value.length ? field.value.map(formatValue).join(", ") : "None selected";
  }
  return formatValue(field.value);
}
function providerFieldGroupLabel(resource: string): string {
  const labels: Record<string, string> = {
    CAMPAIGN: "Campaign settings",
    BUDGET: "Budget and bidding",
    TARGETING: "Audience and targeting",
    AD_GROUP: "Ad groups and keywords",
    AD_SET: "Ad sets and delivery",
    AD: "Ads and copy",
    CREATIVE: "Creative",
    ASSET_GROUP: "Asset groups",
    ASSET: "Media assets",
  };
  return labels[resource] ?? statusLabel(resource);
}
interface BudgetSuggestion {
  currencyCode: string;
  monthlyMinimum: number;
  monthlyMaximum: number;
  source: "USER_INPUT" | "STARTER_ESTIMATE";
  profileCurrencyMismatch?: string;
}

function getResolvedAccountCurrencies(draft: DraftEnvelope | null): string[] {
  const currencyPaths = new Set(["budget.currencyCode", "adSets[0].budget.currencyCode"]);
  const currencies = Object.values(draft?.providerDrafts?.providers ?? {}).flatMap((providerDraft) =>
    providerDraft.fields
      .filter((field) =>
        currencyPaths.has(field.path) &&
        field.state === "RESOLVED" &&
        typeof field.value === "string" &&
        /^[A-Z]{3}$/i.test(field.value),
      )
      .map((field) => String(field.value).toUpperCase()),
  );
  return [...new Set(currencies)];
}

function getBudgetSuggestion(profile: BusinessProfile, accountCurrency?: string): BudgetSuggestion | null {
  const profileCurrency = profile.currency?.trim().toUpperCase();
  const currencyCode = (accountCurrency || profileCurrency || "").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currencyCode)) return null;

  const hasExplicitMonthlyBudget = typeof profile.monthlyAdBudget === "number";
  const suppliedMonthlyBudget = Number(profile.monthlyAdBudget);
  if (hasExplicitMonthlyBudget && Number.isFinite(suppliedMonthlyBudget) && suppliedMonthlyBudget === 0) return null;
  if (
    hasExplicitMonthlyBudget &&
    Number.isFinite(suppliedMonthlyBudget) &&
    suppliedMonthlyBudget > 0 &&
    profileCurrency === currencyCode
  ) {
    return {
      currencyCode,
      monthlyMinimum: suppliedMonthlyBudget,
      monthlyMaximum: suppliedMonthlyBudget,
      source: "USER_INPUT",
    };
  }

  const industryContext = [
    profile.industry?.code ?? "",
    profile.industry?.label ?? "",
    profile.description ?? "",
  ].join(" ").toLowerCase();
  const onlineRetail = profile.businessModel === "ONLINE_ONLY" ||
    /e-?commerce|online\s*(store|retail)|d2c|direct.to.consumer/.test(industryContext);
  const ranges: Record<string, { minimum: number; maximum: number }> = currencyCode === "USD"
    ? { ONLINE: { minimum: 300, maximum: 600 }, OTHER: { minimum: 150, maximum: 300 } }
    : currencyCode === "INR"
      ? { ONLINE: { minimum: 15_000, maximum: 30_000 }, OTHER: { minimum: 7_500, maximum: 15_000 } }
      : {};

  const range = ranges[onlineRetail ? "ONLINE" : "OTHER"];
  if (!range) return null;

  return {
    currencyCode,
    monthlyMinimum: range.minimum,
    monthlyMaximum: range.maximum,
    source: "STARTER_ESTIMATE",
    ...(Number.isFinite(suppliedMonthlyBudget) &&
      suppliedMonthlyBudget > 0 &&
      profileCurrency &&
      profileCurrency !== currencyCode
      ? { profileCurrencyMismatch: profileCurrency }
      : {}),
  };
}

function languageLabel(value: string): string {
  const labels: Record<string, string> = {
    en: "English", hi: "Hindi", bn: "Bengali", ta: "Tamil", te: "Telugu",
    mr: "Marathi", gu: "Gujarati", kn: "Kannada", ml: "Malayalam", pa: "Punjabi",
    es: "Spanish", fr: "French", de: "German", pt: "Portuguese", ar: "Arabic",
    zh: "Chinese", ja: "Japanese", ko: "Korean", it: "Italian", ru: "Russian",
  };
  const normalized = value.trim();
  return labels[normalized.toLowerCase()] ?? normalized;
}

function getCampaignLocationSuggestions(
  profile: BusinessProfile,
  blueprint: Blueprint,
): { locations: string[]; source: string } {
  const explicit = (profile.targetLocations ?? []).map((item) => item.trim()).filter(Boolean);
  if (explicit.length) return { locations: [...new Set(explicit)], source: "Preferred locations explicitly selected in Business Profile" };

  const operationalAreas = (profile.serviceAreas ?? []).map((item) => item.trim()).filter(Boolean);
  if (["SERVICE_AREA", "HYBRID"].includes(profile.businessModel ?? "") && operationalAreas.length) {
    return { locations: [...new Set(operationalAreas)], source: "Operational service areas supplied in Business Profile; confirm these are ad markets" };
  }

  const blueprintLocations = (blueprint.targeting.includedLocations ?? [])
    .map((item) => item.name.trim())
    .filter(Boolean);
  if (blueprintLocations.length) return { locations: [...new Set(blueprintLocations)], source: "AI suggestions from the supplied business and website evidence" };
  return { locations: [], source: "No campaign locations have been supplied or evidenced" };
}

function formatBudgetAmount(amount: number, currencyCode: string): string {
  return new Intl.NumberFormat(currencyCode === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency: currencyCode,
    maximumFractionDigits: 0,
  }).format(amount);
}

export default function OnboardingAiCampaignPage() {
  const router = useRouter();
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [runId, setRunId] = useState("");
  const [afterConnections, setAfterConnections] = useState(false);
  const [runSelectedProviders, setRunSelectedProviders] = useState<string[]>([]);
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [draft, setDraft] = useState<DraftEnvelope | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [runCompleted, setRunCompleted] = useState(false);
  const [retryingSuggestions, setRetryingSuggestions] = useState(false);
  const [suggestionRetryUsed, setSuggestionRetryUsed] = useState(false);
  const [suggestionRetryRequestId, setSuggestionRetryRequestId] = useState<string | null>(null);
  const [suggestionRetryError, setSuggestionRetryError] = useState("");
  const [continuing, setContinuing] = useState(false);
  const [resolvingAccounts, setResolvingAccounts] = useState(false);
  const [providerPreflightLoading, setProviderPreflightLoading] = useState(false);
  const [accountResolutionError, setAccountResolutionError] = useState("");
  const [providerPreflightError, setProviderPreflightError] = useState("");
  const [providerPreflight, setProviderPreflight] = useState<{
    overallStatus?: string;
    checkedAt?: string;
    providers?: Array<{ provider?: string; status?: string; message?: string; accountMessage?: string; warnings?: string[]; checks?: Array<{ id?: string; label?: string; status?: string; message?: string }> }>;
  } | null>(null);
  const [draftError, setDraftError] = useState("");
  const [pageError, setPageError] = useState("");
  const mounted = useRef(false);
  const [privateImageAssets, setPrivateImageAssets] = useState<LibraryAsset[]>([]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("onboardingRunId") ?? "";
    setAfterConnections(params.get("afterConnections") === "1");
    if (!id) {
      setPageError("Your onboarding session is missing. Return to Business Details and start again.");
      setLoading(false);
      return;
    }
    setRunId(id);
  }, []);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    let cancelled = false;
    const loadPrivateImages = async () => {
      try {
        const token = await getToken();
        if (!token) return;
        const [images, logos] = await Promise.all([
          listAssets(token, { kind: "IMAGE", page: 1, pageSize: 100 }).catch(() => null),
          listAssets(token, { kind: "LOGO", page: 1, pageSize: 100 }).catch(() => null),
        ]);
        const assets = [...(images?.assets ?? []), ...(logos?.assets ?? [])]
          .filter((asset) => Boolean(asset.contentUrl))
          .filter((asset, index, all) => all.findIndex((candidate) => candidate.id === asset.id) === index)
          .map((asset) => ({
            id: asset.id,
            name: asset.name,
            kind: asset.kind,
            mimeType: asset.mimeType,
            width: asset.width,
            height: asset.height,
            aspectRatio: asset.aspectRatio,
            contentUrl: asset.contentUrl,
          }));
        if (!cancelled) setPrivateImageAssets(assets);
      } catch {
        if (!cancelled) setPrivateImageAssets([]);
      }
    };
    void loadPrivateImages();
    return () => { cancelled = true; };
  }, [getToken, isLoaded, isSignedIn]);

  const fetchAndResolveDraft = useCallback(async (
    headers: Record<string, string>,
    business: BusinessProfile,
    skipResolveForRetry: boolean,
  ): Promise<DraftEnvelope> => {
    // Always ask the server for the canonical saved draft. The API reuses
    // existing generations and deterministically backfills providerDrafts
    // for older onboarding runs without another AI generation.
    const response = await fetch(`${API_BASE_URL}/api/onboarding/runs/${encodeURIComponent(runId)}/ai-campaign-draft`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({}),
      cache: "no-store",
    });
    const payload = await response.json().catch(() => ({})) as DraftResponse;
    if (!response.ok || !payload.draft) throw new Error(payload.message || `AI campaign generation failed (HTTP ${response.status}).`);
    let activeDraft = payload.draft;

    const profileHasLocationPreferences = Boolean(
      business.targetLocations?.length ||
      (["SERVICE_AREA", "HYBRID"].includes(business.businessModel ?? "") && business.serviceAreas?.length),
    );
    const blueprintHasLocationSuggestions = Boolean(activeDraft.blueprint?.targeting?.includedLocations?.length);
    const hasLanguageHints = Boolean(
      business.preferredLanguages?.length || activeDraft.blueprint?.targeting?.languageCodes?.length,
    );
    const hasBoundAccountNeedsRefresh = Object.values(activeDraft.providerDrafts?.providers ?? {}).some((providerDraft) => {
      const hasSelectedAccount = providerDraft.fields.some((field) =>
        field.path === "campaign.providerAccountId" && Boolean(field.value),
      );
      const budgetModeField = providerDraft.fields.find((field) => field.path === "campaign.budgetMode");
      const budgetMode = typeof budgetModeField?.value === "string" ? budgetModeField.value : null;
      const dailyBudgetPath = providerDraft.provider === "googleAds"
        ? "budget.amount"
        : budgetMode === "AD_SET_DAILY"
          ? "adSets[0].dailyBudgetAmount"
          : budgetMode === "CAMPAIGN_DAILY"
            ? "campaign.dailyBudgetAmount"
            : null;
      const hasMissingBudgetMode = Boolean(
        budgetModeField?.required &&
        (budgetModeField.value === null || budgetModeField.state === "MISSING"),
      );
      const dailyBudgetField = dailyBudgetPath
        ? providerDraft.fields.find((field) => field.path === dailyBudgetPath)
        : undefined;
      const hasMissingBudgetAmount = Boolean(
        dailyBudgetField?.required &&
        (dailyBudgetField.value === null || dailyBudgetField.state === "MISSING"),
      );
      const hasLocationSuggestions = profileHasLocationPreferences || blueprintHasLocationSuggestions;
      const locationPath = providerDraft.provider === "googleAds"
        ? "campaign.targeting.locations"
        : "adSets[0].targeting.includedGeoLocations";
      const locationField = providerDraft.fields.find((field) => field.path === locationPath);
      const geoResourcePath = providerDraft.provider === "googleAds"
        ? "locations.includedGeoTargetConstants"
        : "adSets[0].targeting.includedGeoResourceIds";
      const geoResourceField = providerDraft.fields.find((field) => field.path === geoResourcePath);
      const hasMissingProfileLocations = Boolean(
        hasLocationSuggestions &&
        (
          (locationField && (!Array.isArray(locationField.value) || locationField.value.length === 0)) ||
          (geoResourceField && (!geoResourceField.options || geoResourceField.options.length === 0))
        ),
      );
      const languagePath = providerDraft.provider === "googleAds"
        ? "languages"
        : "adSets[0].targeting.locales";
      const languageField = providerDraft.fields.find((field) => field.path === languagePath);
      const hasMissingPreferredLanguages = Boolean(
        hasLanguageHints &&
        languageField &&
        (!languageField.options || languageField.options.length === 0),
      );
      const hasResolvedCurrency = providerDraft.fields.some((field) =>
        ["budget.currencyCode", "adSets[0].budget.currencyCode"].includes(field.path) &&
        field.state === "RESOLVED" &&
        typeof field.value === "string",
      );
      return hasSelectedAccount &&
        (hasMissingBudgetMode || hasMissingBudgetAmount || hasMissingProfileLocations || hasMissingPreferredLanguages) &&
        hasResolvedCurrency;
    });

    if ((afterConnections || hasBoundAccountNeedsRefresh) && !skipResolveForRetry) {
      setResolvingAccounts(true);
      try {
        const resolveResponse = await fetch(`${API_BASE_URL}/api/onboarding/runs/${encodeURIComponent(runId)}/provider-draft/resolve-selected-accounts`, {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({}),
          cache: "no-store",
        });
        const resolvePayload = await resolveResponse.json().catch(() => ({})) as DraftResponse;
        if (!resolveResponse.ok || !resolvePayload.draft) {
          throw new Error(resolvePayload.message || "Selected advertising accounts could not be attached to the campaign draft.");
        }
        activeDraft = resolvePayload.draft;
      } catch (resolveError) {
        setAccountResolutionError(resolveError instanceof Error ? resolveError.message : "Unable to resolve selected advertising accounts.");
      } finally {
        setResolvingAccounts(false);
      }
    }

    return activeDraft;
  }, [afterConnections, runId]);

  const requestDraft = useCallback(async () => {
    if (!runId || !profile) return;
    try {
      setGenerating(true);
      setDraftError("");
      setAccountResolutionError("");
      const token = await getToken();
      if (!token) throw new Error("Please sign in to generate your campaign draft.");
      const headers = { Authorization: `Bearer ${token}`, Accept: "application/json" };
      const activeDraft = await fetchAndResolveDraft(headers, profile, false);
      setDraft(activeDraft);
    } catch (error) {
      setDraftError(error instanceof Error ? error.message : "AI campaign generation is temporarily unavailable.");
    } finally {
      setGenerating(false);
    }
  }, [fetchAndResolveDraft, getToken, profile, runId]);

  useEffect(() => {
    if (!isLoaded || !runId || mounted.current) return;
    if (!isSignedIn) {
      setPageError("Please sign in to continue onboarding.");
      setLoading(false);
      return;
    }
    mounted.current = true;
    const load = async () => {
      try {
        const token = await getToken();
        if (!token) throw new Error("Unable to retrieve your authentication token.");
        const headers = { Authorization: `Bearer ${token}`, Accept: "application/json" };
        const [runResponse, profileResponse] = await Promise.all([
          fetch(`${API_BASE_URL}/api/onboarding/runs/${encodeURIComponent(runId)}`, { headers, cache: "no-store" }),
          fetch(`${API_BASE_URL}/api/onboarding/business-profile`, { headers, cache: "no-store" }),
        ]);
        const [runPayload, profilePayload] = await Promise.all([
          runResponse.json().catch(() => ({})) as Promise<OnboardingRunResponse>,
          profileResponse.json().catch(() => ({})) as Promise<BusinessProfileResponse>,
        ]);
        if (!runResponse.ok || !runPayload.run) throw new Error(runPayload.message || "Unable to load your onboarding session.");
        if (runPayload.run.mode !== "beginner" && runPayload.run.mode !== "existing_accounts") {
          throw new Error("Invalid onboarding session mode.");
        }
        if (runPayload.run.status === "completed") {
          setRunCompleted(true);
          setProfile(profilePayload.profile ?? null);
          setPageError("This onboarding session has already been handed off. Continue from Campaign Builder or start a new campaign from your workspace.");
          return;
        }
        if (!profileResponse.ok || !profilePayload.profile) throw new Error(profilePayload.message || "Save your Business Profile before generating a campaign draft.");
        setRunSelectedProviders(
          Array.isArray(runPayload.run.selectedProviders) ? runPayload.run.selectedProviders : [],
        );
        const retryState = runPayload.run.aiCampaignDraftRetry;
        setSuggestionRetryUsed(retryState?.status === "SUCCEEDED");
        setSuggestionRetryRequestId(
          retryState?.status === "GENERATING" ? retryState.requestId ?? null : null,
        );
        setRetryingSuggestions(retryState?.status === "GENERATING");
        const business = profilePayload.profile;
        setProfile(business);

        const activeDraft = await fetchAndResolveDraft(headers, business, retryState?.status === "GENERATING");
        setDraft(activeDraft);
      } catch (error) {
        setDraftError(error instanceof Error ? error.message : "Unable to prepare your AI campaign draft.");
      } finally {
        setLoading(false);
      }
    };

    void load();
  }, [afterConnections, getToken, isLoaded, isSignedIn, runId]);

  const retryAiSuggestions = async () => {
    if (!runId || !draft || retryingSuggestions || suggestionRetryUsed) return;
    const requestId = suggestionRetryRequestId ?? crypto.randomUUID();
    setSuggestionRetryRequestId(requestId);
    setRetryingSuggestions(true);
    setSuggestionRetryError("");
    try {
      const token = await getToken();
      if (!token) throw new Error("Please sign in before retrying AI suggestions.");
      const response = await fetch(
        `${API_BASE_URL}/api/onboarding/runs/${encodeURIComponent(runId)}/ai-campaign-draft/retry`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ requestId }),
          cache: "no-store",
        },
      );
      const payload = await response.json().catch(() => ({})) as DraftResponse;
      if (!response.ok) {
        if (payload.code === "AI_CAMPAIGN_RETRY_USED") {
          setSuggestionRetryUsed(true);
          setSuggestionRetryRequestId(null);
        } else if (payload.code === "AI_CAMPAIGN_RETRY_FAILED") {
          setSuggestionRetryRequestId(null);
        }
        throw new Error(payload.message || `Unable to retry AI suggestions (HTTP ${response.status}).`);
      }
      if (payload.draft) {
        setDraft(payload.draft);
        setSuggestionRetryUsed(true);
        setSuggestionRetryRequestId(null);
        setRetryingSuggestions(false);
      } else if (payload.retryInProgress) {
        setRetryingSuggestions(true);
      } else {
        throw new Error("The retry response did not include an updated draft.");
      }
    } catch (error) {
      setSuggestionRetryError(error instanceof Error ? error.message : "Unable to retry AI suggestions.");
      setRetryingSuggestions(false);
    }
  };

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !runId || !retryingSuggestions || !suggestionRetryRequestId) return;
    let cancelled = false;
    const poll = async () => {
      const deadline = Date.now() + 5 * 60 * 1000;
      while (!cancelled && Date.now() < deadline) {
        try {
          const token = await getToken();
          if (!token) throw new Error("Please sign in to check the retry status.");
          const response = await fetch(`${API_BASE_URL}/api/onboarding/runs/${encodeURIComponent(runId)}`, {
            headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
            cache: "no-store",
          });
          const payload = await response.json().catch(() => ({})) as OnboardingRunResponse;
          if (!response.ok || !payload.run) throw new Error(payload.message || "Unable to check retry status.");
          const retryState = payload.run.aiCampaignDraftRetry;
          if (retryState?.status === "SUCCEEDED") {
            const draftResponse = await fetch(`${API_BASE_URL}/api/onboarding/runs/${encodeURIComponent(runId)}/ai-campaign-draft`, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
                Accept: "application/json",
              },
              body: JSON.stringify({}),
              cache: "no-store",
            });
            const draftPayload = await draftResponse.json().catch(() => ({})) as DraftResponse;
            if (!draftResponse.ok || !draftPayload.draft) {
              throw new Error(draftPayload.message || "Unable to load the updated saved draft.");
            }
            if (!cancelled) {
              setDraft(draftPayload.draft);
              setSuggestionRetryUsed(true);
              setSuggestionRetryRequestId(null);
              setRetryingSuggestions(false);
            }
            return;
          }
          if (retryState?.status === "FAILED" || retryState?.status !== "GENERATING") {
            if (!cancelled) {
              setSuggestionRetryRequestId(null);
              setRetryingSuggestions(false);
              if (retryState?.status === "FAILED") {
                setSuggestionRetryError(retryState.lastError || "The retry did not complete. Your saved draft is unchanged.");
              }
            }
            return;
          }
        } catch (error) {
          if (!cancelled) {
            setSuggestionRetryError(error instanceof Error ? error.message : "Unable to check retry status.");
            setRetryingSuggestions(false);
          }
          return;
        }
        await new Promise((resolve) => window.setTimeout(resolve, 1500));
      }
      if (!cancelled) {
        setSuggestionRetryError("The retry is taking longer than expected. You can check again without using another attempt.");
        setRetryingSuggestions(false);
      }
    };
    void poll();
    return () => { cancelled = true; };
  }, [getToken, isLoaded, isSignedIn, retryingSuggestions, runId, suggestionRetryRequestId]);

  const finishOnboarding = async (destination: "builder" | "start" | "dashboard" = "start") => {
    try {
      setContinuing(true);
      setPageError("");
      const token = await getToken();
      if (!token) throw new Error("Please sign in to finish onboarding.");
      const response = await fetch(`${API_BASE_URL}/api/onboarding/runs/${encodeURIComponent(runId)}/complete`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(payload.message || "Unable to finish onboarding.");
      router.push(
        destination === "builder"
          ? `/dashboard/campaigns/new?aiDraftRunId=${encodeURIComponent(runId)}`
          : destination === "dashboard"
            ? "/dashboard"
            : "/dashboard/campaigns/start",
      );
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Unable to finish onboarding.");
    } finally {
      setContinuing(false);
    }
  };

  const runProviderPreflight = async () => {
    try {
      setProviderPreflightLoading(true);
      setProviderPreflightError("");
      setProviderPreflight(null);
      const token = await getToken();
      if (!token) throw new Error("Please sign in to validate the saved provider draft.");

      const handoffResponse = await fetch(
        `${API_BASE_URL}/api/onboarding/runs/${encodeURIComponent(runId)}/provider-draft/validation-request`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({}),
          cache: "no-store",
        },
      );
      const handoff = await handoffResponse.json().catch(() => ({})) as {
        success?: boolean;
        request?: unknown;
        message?: string;
        fieldPaths?: string[];
      };
      if (!handoffResponse.ok || !handoff.request) {
        const details = handoff.fieldPaths?.length ? ` Missing or unconfirmed: ${handoff.fieldPaths.join(", ")}.` : "";
        throw new Error((handoff.message || "The provider draft is not ready for validation.") + details);
      }

      const preflightResponse = await fetch(`${API_BASE_URL}/api/campaign-capabilities/preflight`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(handoff.request),
        cache: "no-store",
      });
      const result = await preflightResponse.json().catch(() => ({})) as {
        success?: boolean;
        overallStatus?: string;
        checkedAt?: string;
        providers?: Array<{ provider?: string; status?: string; message?: string; accountMessage?: string; warnings?: string[]; checks?: Array<{ id?: string; label?: string; status?: string; message?: string }> }>;
        message?: string;
      };
      if (!preflightResponse.ok || result.success !== true) {
        throw new Error(result.message || "Provider preflight could not be completed.");
      }
      setProviderPreflight(result);
    } catch (error) {
      setProviderPreflightError(error instanceof Error ? error.message : "Provider preflight could not be completed.");
    } finally {
      setProviderPreflightLoading(false);
    }
  };
  const continueToConnections = async () => {
    try {
      setContinuing(true);
      setPageError("");
      const token = await getToken();
      if (!token) throw new Error("Please sign in to continue.");
      const response = await fetch(`${API_BASE_URL}/api/onboarding/runs/${encodeURIComponent(runId)}/advance-to-connections`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const payload = await response.json().catch(() => ({})) as { message?: string };
      if (!response.ok) throw new Error(payload.message || "Unable to continue to account connections.");
      router.push(`/onboarding/assets?onboardingRunId=${encodeURIComponent(runId)}`);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Unable to continue.");
    } finally {
      setContinuing(false);
    }
  };

  const blueprint = draft?.blueprint;
  const hasResolvedAccountForPreflight = Object.values(draft?.providerDrafts?.providers ?? {}).some((providerDraft) =>
    providerDraft.fields.some((field) => field.path === "campaign.providerAccountId" && field.state === "RESOLVED" && Boolean(field.value)),
  );
  const goal = blueprint?.strategy.primaryGoal === "UNKNOWN" ? "Choose during review" : statusLabel(blueprint?.strategy.primaryGoal);
  const hasCreativePlatforms = Boolean(
    runSelectedProviders.some((provider) =>
      ["google", "googleAds", "meta", "metaAds"].includes(provider),
    ) ||
    blueprint?.strategy.recommendedChannels?.length ||
    blueprint?.providerRecommendations.googleAds.recommended ||
    blueprint?.providerRecommendations.metaAds.recommended,
  );

  if (!isLoaded || loading) {
    return (
      <main className="flex min-h-[70vh] items-center justify-center px-6">
        <div className="text-center">
          <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-blue-600" />
          <p className="text-sm font-semibold text-slate-800">Preparing your AI campaign draft…</p>
          <p className="mt-1 text-xs text-slate-500">Using your saved Business Profile and permitted website evidence.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-[calc(100vh-5rem)] bg-slate-50 px-4 py-8 text-slate-900 sm:px-6 lg:py-12">
      <div className="mx-auto max-w-6xl">
        <div className="mb-7 flex flex-wrap items-center justify-between gap-3">
          <Link
            href={!runId ? "/onboarding" : `/onboarding/assets?onboardingRunId=${encodeURIComponent(runId)}`}
            className="text-sm font-medium text-slate-500 hover:text-slate-900"
          >
            {!runId ? "← Back to onboarding" : "← Back to Connectivity"}
          </Link>
          <span className="rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800">Step 3 of 3 · AI campaign review</span>
        </div>

        <header className="mb-8">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-600">AI-assisted campaign planning</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">{afterConnections ? "Your campaign preview" : "Your first campaign draft"}</h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600">
            {profile ? `We used the saved Business Profile for ${profile.businessName} to prepare a planning draft.` : "We use your saved Business Profile to prepare a planning draft."}
            {" "}{afterConnections ? "Your selected active AdSyntra advertising accounts are being attached to the draft. Remaining Page, Pixel, Form, geography and audience resources still require their own authenticated lookups." : "No advertising account is connected or changed in this step."}
          </p>
          <p className="mt-2 max-w-3xl text-xs leading-5 text-slate-500">
            This is a read-only preview of your saved AI campaign draft. Finish onboarding to open Campaign Creation, where you can continue with this draft or start a new campaign. Editing and any campaign submission happen in the main campaign builder, not this preview. Nothing is created or published here. Unsupported campaign types remain planning-only.
          </p>
          <p className="mt-2 max-w-3xl text-sm font-semibold text-slate-800">
            This is a preview. No campaign has been created or activated here.
          </p>
        </header>

        <div className="mb-6">
          <AiProcessingDisclosure compact />
        </div>

        {pageError && <div role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{pageError}</div>}

        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-violet-700">AI-generated campaign blueprint</p>
              <h2 className="mt-1 text-xl font-bold text-slate-950">New AI campaign idea</h2>
              <p className="mt-1 text-xs leading-5 text-slate-500">Generated from your Business Profile and any accessible public website evidence.</p>
            </div>
          </div>

          {generating && (
            <div className="mt-5 rounded-xl bg-violet-50 p-4 text-sm text-violet-900">
              AI is researching the supplied business information and validating the draft against AdSyntra&apos;s campaign rules…
            </div>
          )}
          {draftError && !generating && (
            <div role="alert" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
              <p>{draftError}</p>
              <p className="mt-2 text-xs">Your business details and connected accounts remain saved. The onboarding flow does not restart or replace an AI generation.</p>
              {draft && <p className="mt-2 text-xs text-amber-900">Your previously saved campaign draft is preserved and will remain unchanged.</p>}
              {!draft && !runCompleted && profile && (
                <button
                  type="button"
                  onClick={() => void requestDraft()}
                  disabled={generating}
                  className="mt-3 rounded-lg bg-amber-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-950 disabled:opacity-50"
                >
                  Retry draft generation
                </button>
              )}
            </div>
          )}

          {blueprint && profile && (
            <div className="mt-5 space-y-5">
              <p className="text-xs text-slate-500">Campaign blueprint · Goal: {goal}</p>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-4">
                  <h3 className="text-sm font-bold text-slate-900">Campaign strategy</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-700">{blueprint.strategy.summary}</p>
                  <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-indigo-700">
                      {blueprint.strategy.primaryGoalEvidenceIds?.length
                        ? "AI-recommended business objective"
                        : blueprint.strategy.primaryGoal === "UNKNOWN"
                          ? "Business objective needs your input"
                          : "Advertiser-selected business objective"}
                    </p>
                    <p className="mt-1 text-sm font-bold text-slate-900">{goal}</p>
                    <p className="mt-2 text-xs leading-5 text-slate-700">
                      {blueprint.strategy.primaryGoalRationale
                        || "Review this business objective against your intended outcome before continuing."}
                    </p>
                    {blueprint.strategy.primaryGoalEvidenceIds?.length ? (
                      <div className="mt-2">
                        <p className="text-[10px] font-semibold text-slate-600">Evidence used</p>
                        <ul className="mt-1 space-y-1">
                          {blueprint.strategy.primaryGoalEvidenceIds.slice(0, 4).map((id) => {
                            const source = blueprint.research.sources?.find((item) => item.id === id);
                            return (
                              <li key={id} className="text-[11px] leading-4 text-slate-600">
                                {source?.title || source?.kind.replaceAll("_", " ") || id}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ) : null}
                    <p className="mt-2 text-[10px] leading-4 text-slate-500">
                      Suggestion only. AdSyntra does not publish or force this objective; you can review and change it in Campaign Builder.
                    </p>
                  </div>
                  {blueprint.strategy.funnelStage && <p className="mt-2 text-xs text-slate-500">Funnel stage: {statusLabel(blueprint.strategy.funnelStage)}</p>}
                  <p className="mt-1 text-xs text-slate-500">Research: {statusLabel(blueprint.research.status)} · Targeting: {statusLabel(blueprint.targeting.geoStatus)}</p>
                  {profile?.monthlyAdBudget !== undefined && (
                    <p className="mt-2 text-xs leading-5 text-slate-600">
                      Monthly planning amount from your Business Profile: {profile.monthlyAdBudget} {profile.currency ?? ""}. This is planning context, not a campaign budget or spend authorization; choose the actual provider budget in Campaign Builder.
                    </p>
                  )}
                </div>
                <div className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">Business understanding</h3>
                    <span className="text-[10px] font-semibold text-blue-700">AI interpretation of Business Profile and website evidence</span>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-slate-700">{blueprint.businessProfile.valueProposition || "Value proposition needs more business evidence."}</p>
                  {blueprint.businessProfile.offerings?.length ? (
                    <ul className="mt-3 space-y-2">
                      {blueprint.businessProfile.offerings.slice(0, 4).map((item, index) => <li key={index} className="text-xs leading-5 text-slate-600"><strong>{item.name}</strong>{item.summary ? ` — ${item.summary}` : ""}</li>)}
                    </ul>
                  ) : <p className="mt-2 text-xs text-slate-500">No specific offering was asserted without sufficient evidence.</p>}
                </div>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-4">
                  <h3 className="text-sm font-bold text-slate-900">Channel recommendations</h3>
                  <div className="mt-3 space-y-3">
                    {(["googleAds", "metaAds"] as const).map((provider) => {
                      const recommendation = blueprint.providerRecommendations[provider];
                      const capability = draft.capabilityResolution?.providers?.[provider];
                      return (
                        <div key={provider} className="rounded-lg bg-slate-50 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-bold text-slate-900">{labelProvider(provider)}</p>
                            <span className="rounded-full bg-white px-2 py-1 text-[10px] font-semibold text-slate-600">{capability?.status ? statusLabel(capability.status) : recommendation?.recommended ? "Recommended for review" : "Not recommended yet"}</span>
                          </div>
                          <p className="mt-1 text-xs leading-5 text-slate-600">{recommendation?.rationale || "Not enough evidence to recommend this channel yet."}</p>
                          {capability?.label && <p className="mt-1 text-[11px] text-slate-500">Registry match: {capability.label}</p>}
                        </div>
                      );
                    })}
                  </div>
                  <p className="mt-3 text-[11px] leading-5 text-slate-500">These are planning recommendations only. Provider accounts must be connected before any live provider setup or campaign action.</p>
                </div>
                <div className="rounded-xl border border-slate-200 p-4">
                  <h3 className="text-sm font-bold text-slate-900">Audience and targeting ideas</h3>
                  {blueprint.strategy.audiences?.length ? (
                    <ul className="mt-3 space-y-2">
                      {blueprint.strategy.audiences.slice(0, 4).map((audience, index) => <li key={index} className="rounded-lg bg-slate-50 p-3"><p className="text-xs font-semibold text-slate-900">{audience.name}</p><p className="mt-1 text-xs leading-5 text-slate-600">{audience.description}</p></li>)}
                    </ul>
                  ) : <p className="mt-2 text-xs text-slate-500">Audience details need further confirmation.</p>}
                  <p className="mt-3 text-xs leading-5 text-slate-600">{blueprint.targeting.notes?.join(" ") || "No target locations are assumed from your registered business address."}</p>
                </div>
              </div>

              {draft.providerDrafts?.providers && (
                <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-4 sm:px-6">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">Provider campaign details</h3>
                      <p className="mt-1 text-xs leading-5 text-slate-600">
                        Review the complete Google Ads and Meta Ads setup. All information below is read-only.
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1.5 text-[10px] font-semibold text-blue-800">
                      <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
                      Preview only · No changes made
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-4 p-4 sm:p-5">
                    {Object.entries(draft.providerDrafts.providers).map(([provider, providerDraft]) => {
                      const accountField = providerDraft.fields.find((item) => item.path === "campaign.providerAccountId");
                      const accountResolved = accountField?.state === "RESOLVED" && Boolean(accountField.value);
                      const accountReason = providerDraft.reasons.find((reason) => /^selected account resolved:/i.test(reason));
                      const accountName = accountReason?.replace(/^selected account resolved:\s*/i, "");
                      const accountCurrencyField = providerDraft.fields.find((item) =>
                        ["budget.currencyCode", "adSets[0].budget.currencyCode"].includes(item.path) &&
                        item.state === "RESOLVED",
                      );
                      const currencyCode = typeof accountCurrencyField?.value === "string"
                        ? accountCurrencyField.value
                        : undefined;
                      const fieldGroups = providerDraft.fields.reduce<Record<string, ProviderDraftFieldView[]>>((groups, field) => {
                        const resource = field.resource || "OTHER";
                        (groups[resource] ??= []).push(field);
                        return groups;
                      }, {});
                      const reviewReasons = [...new Set(
                        providerDraft.reasons.filter((reason) => !/^selected account resolved:/i.test(reason)),
                      )];
                      return (
                        <article key={provider} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                          <div className="flex items-start gap-3 border-b border-slate-100 p-4 sm:p-5">
                            <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-bold ${provider === "googleAds" ? "bg-blue-50 text-blue-700" : "bg-indigo-50 text-indigo-700"}`}>
                              {provider === "googleAds" ? "G" : "M"}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <h4 className="text-sm font-bold text-slate-900">{labelProvider(provider)}</h4>
                                  <p className="mt-0.5 text-xs text-slate-500">{providerDraft.label || (providerDraft.campaignType ? statusLabel(providerDraft.campaignType) : "Campaign setup")}</p>
                                </div>
                              </div>
                            </div>
                          </div>
                          <div className="grid gap-2.5 p-4 sm:grid-cols-3 sm:p-5">
                            <div className="min-w-0 rounded-xl bg-slate-50 px-3 py-2.5">
                              <p className="text-[10px] font-medium text-slate-500">Campaign name</p>
                              <p className="mt-1 truncate text-xs font-semibold text-slate-800">{blueprint.campaignDefaults.campaignName || "Name to be confirmed"}</p>
                            </div>
                            <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                              <p className="text-[10px] font-medium text-slate-500">Campaign goal</p>
                              <p className="mt-1 text-xs font-semibold text-slate-800">{statusLabel(blueprint.strategy.primaryGoal)}</p>
                            </div>
                            <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                              <p className="text-[10px] font-medium text-slate-500">Ad account</p>
                              <p className="mt-1 truncate text-xs font-semibold text-slate-800">{accountResolved ? accountName || "Connected" : "Needs connection"}</p>
                            </div>
                          </div>
                          {reviewReasons.length > 0 && (
                            <div className="mx-4 mb-4 rounded-xl border border-amber-100 bg-amber-50/70 px-3 py-2.5 sm:mx-5">
                              <p className="text-[10px] font-semibold text-amber-900">Review notes</p>
                              {reviewReasons.slice(0, 3).map((reason, index) => <p key={index} className="mt-1 text-[11px] leading-4 text-amber-800">{reason}</p>)}
                            </div>
                          )}
                          <div className="border-t border-slate-100 px-4 py-3 sm:px-5">
                            <details open>
                              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-2 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50">
                                <span>Campaign details by category</span>
                                <span aria-hidden="true" className="text-base leading-none">+</span>
                              </summary>
                              <div className="mt-3 space-y-2">
                                {Object.entries(fieldGroups).map(([resource, fields]) => (
                                  <details key={resource} className="group rounded-xl border border-slate-200 bg-slate-50/50">
                                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-3 text-xs font-semibold text-slate-800 hover:bg-slate-50">
                                      <span>{providerFieldGroupLabel(resource)}</span>
                                      <span className="text-slate-400 transition-transform group-open:rotate-45" aria-hidden="true">+</span>
                                    </summary>
                                    <div className="grid gap-2 border-t border-slate-100 p-3 md:grid-cols-2">
                                      {fields.map((field) => (
                                        <article key={field.path} className="min-w-0 rounded-lg border border-slate-100 bg-white p-3">
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <h5 className="text-[11px] font-semibold leading-4 text-slate-800">{field.label}</h5>
                                            <span className={field.source === "AI_BLUEPRINT" ? "text-[9px] font-semibold text-blue-700" : "text-[9px] font-medium text-slate-400"}>
                                              {providerFieldSourceLabel(field.source)}
                                            </span>
                                          </div>
                                          <p className={field.source === "AI_BLUEPRINT" ? "mt-2 rounded-md bg-blue-50/70 px-2 py-1.5 text-xs leading-5 text-slate-900" : "mt-2 break-words text-xs leading-5 text-slate-900"}>{providerFieldValueLabel(field, currencyCode)}</p>
                                          {field.validationMessages?.map((message, index) => (
                                            <p key={index} className="mt-2 text-[10px] leading-4 text-rose-700">{message}</p>
                                          ))}
                                          {field.note && <p className="mt-2 text-[10px] leading-4 text-slate-500">{field.note}</p>}
                                        </article>
                                      ))}
                                    </div>
                                  </details>
                                ))}
                              </div>
                              <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[10px] leading-4 text-slate-500">
                                Provider API {providerDraft.apiVersion} · Campaign structure: {providerDraft.resourceHierarchy.join(" → ")} · {statusLabel(providerDraft.liveCreateScope)}
                              </div>
                            </details>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                  {accountResolutionError && <p role="alert" className="mx-5 mb-4 rounded-lg bg-rose-50 p-3 text-xs leading-5 text-rose-800">{accountResolutionError}</p>}
                  <p className="border-t border-slate-100 px-5 py-3 text-[11px] leading-5 text-slate-500 sm:px-6">
                    This section is a read-only campaign preview. Review or change settings later in Campaign Creation; nothing here creates or updates an advertising campaign.
                  </p>
                  <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h4 className="text-xs font-bold text-slate-900">Read-only provider preflight</h4>
                        <p className="mt-1 text-[11px] leading-5 text-slate-600">
                          {hasResolvedAccountForPreflight
                            ? "Checks the saved provider configuration and account prerequisites. This does not create or modify campaigns."
                            : "Connect and select an advertising account first to run provider preflight checks."}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void runProviderPreflight()}
                        disabled={providerPreflightLoading || resolvingAccounts || !hasResolvedAccountForPreflight}
                        className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {providerPreflightLoading ? "Checking providers…" : "Run provider preflight"}
                      </button>
                    </div>
                    {providerPreflightError && <p role="alert" className="mt-3 rounded-md bg-rose-50 p-2 text-[11px] leading-5 text-rose-800">{providerPreflightError}</p>}
                    {providerPreflight && (
                      <div className="mt-3">
                        <p className="text-xs font-semibold text-slate-900">Overall status: {statusLabel(providerPreflight.overallStatus)}</p>
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          {(providerPreflight.providers ?? []).map((item, index) => (
                            <div key={item.provider ?? index} className="rounded-md border border-slate-200 bg-white p-2">
                              <p className="text-[11px] font-semibold text-slate-900">{labelProvider(item.provider ?? "Provider")} · {statusLabel(item.status)}</p>
                              {(item.message || item.accountMessage) && <p className="mt-1 text-[10px] leading-4 text-slate-600">{item.message || item.accountMessage}</p>}
                              {item.checks?.length ? <ul className="mt-2 space-y-1 text-[10px] leading-4 text-slate-600">{item.checks.map((check, checkIndex) => <li key={check.id ?? checkIndex}><span className="font-semibold">{check.label}: {statusLabel(check.status)}</span> — {check.message}</li>)}</ul> : null}
                              {item.warnings?.length ? <ul className="mt-1 list-disc pl-4 text-[10px] leading-4 text-amber-800">{item.warnings.slice(0, 3).map((warning, warningIndex) => <li key={warningIndex}>{warning}</li>)}</ul> : null}
                            </div>
                          ))}
                        </div>
                        <p className="mt-2 text-[10px] text-slate-500">Checked {providerPreflight.checkedAt ? new Date(providerPreflight.checkedAt).toLocaleString() : "just now"}. No provider campaign was created.</p>
                      </div>
                    )}
                  </div>
                </section>
              )}

              {blueprint.planningForecast && (
                <section className="rounded-xl border border-blue-100 bg-blue-50/40 p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">Reach &amp; frequency planning estimates</h3>
                      <p className="mt-1 text-xs leading-5 text-slate-600">
                        AI-generated {blueprint.planningForecast.periodDays}-day scenario ranges. These are planning assumptions, not actual delivery metrics or provider forecasts.
                      </p>
                    </div>
                    <span className="text-[10px] font-semibold text-blue-700">AI estimate · Not account data</span>
                  </div>
                  <div className="mt-3 grid gap-3 md:grid-cols-2">
                    {(["googleAds", "metaAds"] as const).map((provider) => {
                      const estimate = blueprint.planningForecast?.providerEstimates?.[provider];
                      if (!estimate) return null;
                      return (
                        <div key={provider} className="rounded-lg border border-slate-200 bg-white p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-bold text-slate-900">{labelProvider(provider)}</p>
                            <span className="text-[10px] font-medium text-slate-500">{statusLabel(estimate.status)}</span>
                          </div>
                          {estimate.status === "DIRECTIONAL" ? (
                            <>
                              <div className="mt-3 grid grid-cols-3 gap-2">
                                <div>
                                  <p className="text-[10px] text-slate-500">Reach</p>
                                  <p className="mt-1 text-xs font-semibold text-slate-900">{formatEstimateRange(estimate.reach)}</p>
                                </div>
                                <div>
                                  <p className="text-[10px] text-slate-500">Frequency</p>
                                  <p className="mt-1 text-xs font-semibold text-slate-900">{formatEstimateRange(estimate.frequency, "x")}</p>
                                </div>
                                <div>
                                  <p className="text-[10px] text-slate-500">Impressions</p>
                                  <p className="mt-1 text-xs font-semibold text-slate-900">{formatEstimateRange(estimate.impressions)}</p>
                                </div>
                              </div>
                              <p className="mt-2 text-[10px] text-slate-500">
                                Planning budget share: {estimate.budgetSharePercent.toFixed(1)}% · Confidence: {Math.round(estimate.confidence * 100)}%
                              </p>
                            </>
                          ) : (
                            <p className="mt-2 text-xs leading-5 text-slate-600">
                              {estimate.limitations[0] || "A reach/frequency scenario is not available from the current inputs."}
                            </p>
                          )}
                          {estimate.assumptions.length > 0 && (
                            <p className="mt-2 text-[10px] leading-4 text-slate-500">Assumptions: {estimate.assumptions.join(" ")}</p>
                          )}
                          {estimate.limitations.length > 1 && (
                            <p className="mt-2 text-[10px] leading-4 text-slate-500">{estimate.limitations.slice(1).join(" ")}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <p className="mt-3 text-[10px] leading-4 text-slate-500">
                    Planning budget: {formatPlanningBudget(blueprint.planningForecast.monthlyBudgetAmount, blueprint.planningForecast.currencyCode)}
                    {" "}· Only explicitly selected Business Profile target markets are used. Actual reach and frequency vary with auction conditions, inventory, targeting, creative, account eligibility and measurement.
                  </p>
                </section>
              )}

              {(() => {
                const headlines = (blueprint.messaging.headlines ?? []).slice(0, 4);
                const longHeadlines = (blueprint.messaging.longHeadlines ?? []).slice(0, 3);
                const primaryTexts = (blueprint.messaging.primaryTexts ?? []).slice(0, 2);
                const descriptions = (blueprint.messaging.descriptions ?? []).slice(0, 2);
                const hasMessagingItems =
                  headlines.length > 0 ||
                  longHeadlines.length > 0 ||
                  primaryTexts.length > 0 ||
                  descriptions.length > 0;
                return (
                  <div className="rounded-xl border border-slate-200 p-4">
                    <h3 className="text-sm font-bold text-slate-900">Draft messaging</h3>
                    {hasMessagingItems ? (
                      <div className="mt-3 grid gap-3 md:grid-cols-2">
                        {headlines.map((headline, index) => <div key={index} className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">AI headline {index + 1}</p><p className="mt-1 text-sm font-semibold text-slate-900">{headline}</p></div>)}
                        {longHeadlines.map((headline, index) => <div key={`long-${index}`} className="rounded-lg bg-blue-50/60 p-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-blue-700">AI long headline {index + 1}</p><p className="mt-1 text-sm font-semibold text-slate-900">{headline}</p></div>)}
                        {primaryTexts.map((text, index) => <div key={`text-${index}`} className="rounded-lg bg-blue-50/50 p-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-blue-700">AI primary text {index + 1}</p><p className="mt-1 text-sm leading-5 text-slate-700">{text}</p></div>)}
                        {descriptions.map((description, index) => <div key={`description-${index}`} className="rounded-lg bg-blue-50/50 p-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-blue-700">AI description {index + 1}</p><p className="mt-1 text-sm leading-5 text-slate-700">{description}</p></div>)}
                      </div>
                    ) : (
                      <p className="mt-2 rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                        Ad copy headlines and descriptions were not generated yet because required business context (products/services, website details, or campaign objective) still needs confirmation below.
                      </p>
                    )}
                  </div>
                );
              })()}


              {profile && (
                <AiCreativeStudio
                  key={runId}
                  runId={runId}
                  businessName={profile.businessName}
                  initialCreative={draft.aiCreative}
                  initialGeneration={draft.creativeGeneration}
                  canAutoGenerate={hasCreativePlatforms}
                  onDraftUpdated={(updatedDraft) => setDraft(updatedDraft as DraftEnvelope)}
                />
              )}

              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                <h3 className="text-sm font-bold text-amber-950">Needs your review</h3>
                {blueprint.review.blockingQuestions?.length ? (
                  <ul className="mt-2 space-y-2">{blueprint.review.blockingQuestions.slice(0, 6).map((item, index) => <li key={index} className="text-xs leading-5 text-amber-900"><strong>{item.blocking ? "Required: " : ""}</strong>{item.question}</li>)}</ul>
                ) : <p className="mt-2 text-xs leading-5 text-amber-900">Review all suggested objectives, audience, geography and creative claims before using this draft.</p>}
                {blueprint.review.warnings?.length ? <p className="mt-2 text-xs leading-5 text-amber-900">{blueprint.review.warnings.slice(0, 4).join(" ")}</p> : null}
              </div>
              {profile && (() => {
                const accountCurrencies = getResolvedAccountCurrencies(draft);
                const budget = getBudgetSuggestion(
                  profile,
                  accountCurrencies.length === 1 ? accountCurrencies[0] : undefined,
                );
                if (!budget) return null;
                const dailyMinimum = budget.monthlyMinimum / 30.4;
                const dailyMaximum = budget.monthlyMaximum / 30.4;
                const isRange = budget.monthlyMinimum !== budget.monthlyMaximum;
                return (
                  <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wide text-blue-700">
                          {budget.source === "USER_INPUT" ? "Your monthly budget" : "Suggested starter test budget"}
                        </p>
                        <p className="mt-1 text-lg font-bold text-slate-950">
                          {formatBudgetAmount(budget.monthlyMinimum, budget.currencyCode)}
                          {isRange ? ` – ${formatBudgetAmount(budget.monthlyMaximum, budget.currencyCode)}` : ""}
                          <span className="ml-1 text-xs font-medium text-slate-500">/ month</span>
                        </p>
                        <p className="mt-1 text-xs text-slate-600">
                          Approx. {formatBudgetAmount(dailyMinimum, budget.currencyCode)}
                          {isRange ? ` – ${formatBudgetAmount(dailyMaximum, budget.currencyCode)}` : ""}
                          {" / day total before selected-provider split"}
                        </p>
                      </div>
                      <span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-semibold text-blue-800">
                        {budget.source === "USER_INPUT" ? "Based on your input" : "Planning estimate"}
                      </span>
                    </div>
                    <p className="mt-3 text-[11px] leading-5 text-slate-600">
                      {budget.source === "USER_INPUT"
                        ? "This uses the monthly amount you entered in Business Profile."
                        : "This is a conservative starter range based on the saved business model and industry. It is a planning estimate, not a performance guarantee; start at the lower end and review results before scaling."}
                      {budget.profileCurrencyMismatch
                        ? ` Your saved monthly amount is in ${budget.profileCurrencyMismatch}, so it was not converted. This estimate uses the selected ad account currency (${budget.currencyCode}).`
                        : ""}
                      {accountCurrencies.length > 1
                        ? " Selected advertising accounts use different currencies, so this card is general guidance; each provider field uses its own account currency."
                        : ""}
                      {" "}No provider spend is authorized automatically. Confirm or edit the proposed amount in Campaign Creation before publishing.
                    </p>
                  </div>
                );
              })()}
              {(() => {
                const targeting = getCampaignLocationSuggestions(profile, blueprint);
                const preferredLanguages = [...new Set((profile.preferredLanguages ?? []).map(languageLabel))];
                const evidencedLanguages = [...new Set((blueprint.targeting.languageCodes ?? []).map(languageLabel))];
                const languages = [...new Set([...preferredLanguages, ...evidencedLanguages])];
                return (
                  <div className="rounded-xl border border-slate-200 p-4">
                    <h3 className="text-sm font-bold text-slate-900">Targeting suggestions from your Business Profile</h3>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <div>
                        <p className="text-[11px] font-semibold text-slate-700">Campaign locations</p>
                        {targeting.locations.length
                          ? <p className="mt-1 text-xs leading-5 text-slate-600">{targeting.locations.join(", ")}</p>
                          : <p className="mt-1 text-xs leading-5 text-slate-500">Not supplied. Add preferred campaign locations or service areas in Business Profile.</p>}
                        <p className="mt-1 text-[10px] leading-4 text-slate-500">{targeting.source}. Provider location IDs still require an account lookup and advertiser confirmation.</p>
                      </div>
                      <div>
                        <p className="text-[11px] font-semibold text-slate-700">Preferred ad languages</p>
                        {preferredLanguages.length
                          ? <p className="mt-1 text-xs leading-5 text-slate-600">{preferredLanguages.join(", ")}</p>
                          : <p className="mt-1 text-xs leading-5 text-slate-500">No advertiser language preference is saved.</p>}
                        {evidencedLanguages.length > 0 && (
                          <p className="mt-1 text-xs leading-5 text-slate-600">Also evidenced from supplied business/website context: {evidencedLanguages.join(", ")}</p>
                        )}
                        {!languages.length && <p className="mt-1 text-xs leading-5 text-slate-500">No language evidence was supplied. Add customer languages in Business Details if appropriate.</p>}
                        <p className="mt-1 text-[10px] leading-4 text-slate-500">Language is never guessed from country or address. Only provider-supported options can be selected. The current Google Search draft does not expose manual language criteria; eligible Google campaign types and Meta use account-supported language/locale lookups.</p>
                      </div>
                    </div>
                    {(profile.address?.locality || profile.countryCode || profile.timezone || profile.serviceAreas?.length) && (
                      <div className="mt-3 rounded-lg bg-slate-50 p-3">
                        <p className="text-[11px] font-semibold text-slate-700">Other Business Profile location context</p>
                        {profile.address?.locality && (
                          <p className="mt-1 text-xs leading-5 text-slate-600">Registered business address: {[profile.address.locality, profile.address.administrativeArea, profile.address.countryCode].filter(Boolean).join(", ")}</p>
                        )}
                        {profile.countryCode && <p className="mt-1 text-xs leading-5 text-slate-600">Business country: {profile.countryCode}</p>}
                        {profile.timezone && <p className="mt-1 text-xs leading-5 text-slate-600">Business time zone: {profile.timezone}</p>}
                        {profile.serviceAreas?.length ? <p className="mt-1 text-xs leading-5 text-slate-600">Operational service areas: {profile.serviceAreas.join(", ")}</p> : null}
                        <p className="mt-1 text-[10px] leading-4 text-slate-500">Address and country are profile context, not automatic ad targeting. Review or enter preferred campaign markets separately.</p>
                      </div>
                    )}
                  </div>
                );
              })()}
              <div className="rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                Blueprint default budget: {blueprint.campaignDefaults.dailyBudgetMinor === null ? "Not set — advertiser confirmation required" : `${blueprint.campaignDefaults.dailyBudgetMinor} minor currency units`} · Resolved ad account currency: {getResolvedAccountCurrencies(draft).join(", ") || "Not resolved"} · Schedule: {blueprint.campaignDefaults.startDate || "Not set"}. Account-specific budget suggestions are displayed in the provider details above.
              </div>
            </div>
          )}
        </section>

        {draft && (
          <section className="rounded-xl border border-blue-100 bg-blue-50/60 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-semibold text-slate-900">Want another set of AI suggestions?</p>
                <p className="mt-1 text-xs leading-5 text-slate-600">
                  You have one retry. Your confirmed settings, edits, account selections, budget and creative assets will be kept.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void retryAiSuggestions()}
                disabled={retryingSuggestions || suggestionRetryUsed || generating || continuing}
                className="shrink-0 rounded-xl border border-blue-300 bg-white px-4 py-2.5 text-sm font-semibold text-blue-800 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {retryingSuggestions ? "Retrying suggestions…" : "Retry AI Suggestions"}
              </button>
            </div>
            {suggestionRetryUsed && (
              <p className="mt-3 text-xs text-slate-600">Your one-time retry has been used.</p>
            )}
            {suggestionRetryError && (
              <p role="alert" className="mt-3 text-sm text-red-700">{suggestionRetryError}</p>
            )}
          </section>
        )}

        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Link
            href={!runId ? "/onboarding" : `/onboarding/assets?onboardingRunId=${encodeURIComponent(runId)}`}
            className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            {!runId ? "Back to onboarding" : "Back to Connectivity"}
          </Link>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            {runId && !runCompleted && !afterConnections && (
              <button type="button" onClick={() => void continueToConnections()} disabled={continuing || resolvingAccounts || generating || retryingSuggestions} className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60">
                {continuing ? "Opening account setup…" : "Connect ad accounts first"}
              </button>
            )}
            {runId && !runCompleted && (
              <button type="button" onClick={() => void finishOnboarding("dashboard")} disabled={continuing || resolvingAccounts || generating || retryingSuggestions} className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60">
                {continuing ? "Finishing onboarding…" : "Finish onboarding · Go to Dashboard"}
              </button>
            )}
            {runCompleted ? (
              <>
                <Link href="/dashboard" className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50">
                  Go to Dashboard
                </Link>
                <Link href="/dashboard/campaigns/new" className="rounded-xl bg-blue-600 px-6 py-3 text-center text-sm font-semibold text-white shadow-sm hover:bg-blue-700">
                  Open Campaign Builder
                </Link>
              </>
            ) : (
              <button type="button" onClick={() => void finishOnboarding("builder")} disabled={!draft || continuing || resolvingAccounts || generating || retryingSuggestions} className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60">
                {continuing ? "Opening Campaign Builder…" : "Continue with AI draft in Campaign Builder"}
              </button>
            )}
          </div>
        </div>
        {draft && !runCompleted && (
          <p className="mt-4 text-center text-xs leading-5 text-slate-500">Your AI draft is saved on this onboarding run. Continue to Campaign Builder to review and edit it. No campaign is created or published in this preview.</p>
        )}
      </div>
    </main>
  );
}
