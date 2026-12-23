"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useRef, useState } from "react";
import { listAssets, type LibraryAsset } from "@/lib/asset-library-api";
import { fetchCampaignTemplates } from "@/lib/campaign-template-api";
import type {
  CampaignStarterTemplate,
  CampaignTemplateRecommendation,
} from "@/features/campaign-template-picker/campaign-template-picker.types";
import AiCreativeStudio from "./ai-creative-studio";
import type {
  AiCampaignCreativeDraft,
  AiCampaignCreativeGeneration,
} from "./ai-creative-studio.types";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000";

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
  };
  strategy: {
    primaryGoal: string;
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
    primaryTexts?: string[];
    descriptions?: string[];
    callToActionSuggestions?: string[];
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
  source?: "AI_BLUEPRINT" | "BUSINESS_PROFILE" | "USER_INPUT" | "PROVIDER_REGISTRY" | "ACCOUNT_LOOKUP" | "NONE";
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
  run?: { mode?: string; primaryGoal?: string; selectedProviders?: string[]; aiCampaignDraft?: DraftEnvelope | null } | null;
  message?: string;
}
interface DraftResponse {
  success?: boolean;
  draft?: DraftEnvelope;
  message?: string;
}

function labelProvider(provider: string): string {
  return provider === "googleAds" ? "Google Ads" : provider === "metaAds" ? "Meta Ads" : provider;
}
function statusLabel(status?: string): string {
  return (status ?? "UNKNOWN").replaceAll("_", " ").toLowerCase().replace(/^./, (value) => value.toUpperCase());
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
function providerFieldSourceLabel(source?: ProviderDraftFieldView["source"]): string {
  const labels: Record<NonNullable<ProviderDraftFieldView["source"]>, string> = {
    AI_BLUEPRINT: "AI suggestion",
    BUSINESS_PROFILE: "Business profile",
    USER_INPUT: "Your input",
    PROVIDER_REGISTRY: "Platform requirement",
    ACCOUNT_LOOKUP: "Connected account",
    NONE: "Not supplied",
  };
  return source ? labels[source] : labels.NONE;
}
function providerFieldStateTone(state: string): string {
  if (["RESOLVED", "VALID"].includes(state)) return "bg-emerald-50 text-emerald-700";
  if (["INVALID", "BLOCKED", "UNSUPPORTED"].includes(state)) return "bg-rose-50 text-rose-700";
  if (["MISSING", "LOOKUP_PENDING", "PROPOSED"].includes(state)) return "bg-amber-50 text-amber-800";
  return "bg-slate-100 text-slate-600";
}
function providerFieldRequirementLabel(requirement: string, field?: ProviderDraftFieldView): string {
  if (field && field.value !== null && field.requiresConfirmation) return "Confirm suggestion";
  const labels: Record<string, string> = {
    AI_PROPOSABLE: "AI suggestion",
    ADVERTISER_REQUIRED: "Your input",
    ACCOUNT_LOOKUP_REQUIRED: "Account lookup",
    SYSTEM_DERIVED: "System setting",
    UNSUPPORTED: "Not supported",
  };
  return labels[requirement] ?? statusLabel(requirement);
}
function profileDescription(profile: BusinessProfile): string {
  const marketing = profile.marketingContext;
  const value = [
    profile.businessName ? `Business: ${profile.businessName}` : "",
    profile.brandName ? `Brand name: ${profile.brandName}` : "",
    profile.industry?.label ? `Industry: ${profile.industry.label}` : "",
    profile.businessModel ? `Business model: ${profile.businessModel.toLowerCase().replaceAll("_", " ")}` : "",
    profile.productPriceRange ? `Product/service price range: ${profile.productPriceRange}` : "",
    profile.monthlyAdBudget !== undefined ? `Monthly advertising budget: ${profile.monthlyAdBudget} ${profile.currency ?? ""}` : "",
    profile.targetLocations?.length ? `Preferred campaign target locations: ${profile.targetLocations.slice(0, 8).join(", ").slice(0, 500)}` : "",
    profile.preferredLanguages?.length ? `Preferred ad languages: ${profile.preferredLanguages.slice(0, 12).join(", ")}` : "",
    profile.landingPageUrl ? `Preferred landing page: ${profile.landingPageUrl.slice(0, 250)}` : "",
    profile.competitorWebsites?.length ? `Competitor website references: ${profile.competitorWebsites.slice(0, 3).map((url) => url.slice(0, 180)).join(", ")}` : "",
    marketing?.productOrService ? `Products or services: ${marketing.productOrService}` : "",
    marketing?.targetCustomer ? `Target customer: ${marketing.targetCustomer}` : "",
    marketing?.differentiator ? `Differentiator: ${marketing.differentiator}` : "",
    marketing?.workflow ? `Main use case: ${marketing.workflow}` : "",
    profile.description ? `Business description: ${profile.description.slice(0, 400)}` : "",
  ].filter(Boolean).join(". ");
  return value.length >= 20 ? value.slice(0, 2_000) : `Business profile for ${profile.businessName} in ${profile.industry?.label ?? "the selected industry"}.`;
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

  const hasExplicitMonthlyBudget = profile.monthlyAdBudget !== undefined && profile.monthlyAdBudget !== null;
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
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [draft, setDraft] = useState<DraftEnvelope | null>(null);
  const [templates, setTemplates] = useState<CampaignStarterTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [applyingTemplate, setApplyingTemplate] = useState(false);
  const [recommendations, setRecommendations] = useState<CampaignTemplateRecommendation[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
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
  const [templateError, setTemplateError] = useState("");
  const [pageError, setPageError] = useState("");
  const mounted = useRef(false);
  const [privateImageAssets, setPrivateImageAssets] = useState<LibraryAsset[]>([]);
  const [sectionRefinementInstructions, setSectionRefinementInstructions] = useState<Record<string, string>>({});
  const [sectionRefinementLoading, setSectionRefinementLoading] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("onboardingRunId") ?? "";
    setSelectedTemplateId(params.get("templateId") ?? "");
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

  const loadTemplates = useCallback(async (business: BusinessProfile, primaryGoal?: string) => {
    setLoadingTemplates(true);
    setTemplateError("");
    try {
      const objectiveMap: Record<string, "SALES" | "LEADS" | "WEBSITE_TRAFFIC" | "AWARENESS" | "ENGAGEMENT" | "APP_PROMOTION"> = {
        SALES: "SALES",
        LEADS: "LEADS",
        WEBSITE_TRAFFIC: "WEBSITE_TRAFFIC",
        AWARENESS: "AWARENESS",
        ENGAGEMENT: "ENGAGEMENT",
        APP_INSTALLS: "APP_PROMOTION",
      };
      const result = await fetchCampaignTemplates({
        businessName: business.businessName,
        businessDescription: profileDescription(business),
        productOrService: business.marketingContext?.productOrService,
        targetCustomer: business.marketingContext?.targetCustomer,
        differentiator: business.marketingContext?.differentiator,
        workflow: business.marketingContext?.workflow,
        industry: business.industry?.code || business.industry?.label,
        businessModel: business.businessModel,
        objective: primaryGoal ? objectiveMap[primaryGoal] : undefined,
      });
      setTemplates(result.templates.slice(0, 6));
      setRecommendations(result.recommendations);
    } catch (error) {
      setTemplateError(error instanceof Error ? error.message : "Could not load the existing campaign template suggestions.");
    } finally {
      setLoadingTemplates(false);
    }
  }, []);

  const requestDraft = useCallback(async () => {
    if (!runId) return;
    try {
      setGenerating(true);
      setDraftError("");
      const token = await getToken();
      if (!token) throw new Error("Please sign in to generate your campaign draft.");
      const response = await fetch(`${API_BASE_URL}/api/onboarding/runs/${encodeURIComponent(runId)}/ai-campaign-draft`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({}),
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({})) as DraftResponse;
      if (!response.ok || !payload.draft) throw new Error(payload.message || `AI campaign generation failed (HTTP ${response.status}).`);
      setDraft(payload.draft);
    } catch (error) {
      setDraftError(error instanceof Error ? error.message : "AI campaign generation is temporarily unavailable.");
    } finally {
      setGenerating(false);
    }
  }, [getToken, runId]);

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
        if (runPayload.run.mode !== "beginner") throw new Error("This AI draft step is available only in beginner onboarding.");
        if (!profileResponse.ok || !profilePayload.profile) throw new Error(profilePayload.message || "Save your Business Profile before generating a campaign draft.");
        const business = profilePayload.profile;
        setProfile(business);
        void loadTemplates(business, runPayload.run.primaryGoal);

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

        if (afterConnections || hasBoundAccountNeedsRefresh) {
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

        setDraft(activeDraft);
      } catch (error) {
        setDraftError(error instanceof Error ? error.message : "Unable to prepare your AI campaign draft.");
      } finally {
        setLoading(false);
      }
    };

    void load();
  }, [afterConnections, getToken, isLoaded, isSignedIn, loadTemplates, runId]);

  const finishOnboarding = async (openDraftInBuilder = false) => {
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
        openDraftInBuilder
          ? `/dashboard/campaigns/new?aiDraftRunId=${encodeURIComponent(runId)}`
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
 const  refineBlueprintSection = async (section: "targeting" | "messaging") => {
    const instruction = sectionRefinementInstructions[section]?.trim() ?? "";
    if (instruction.length < 8) return;

    try {
      setSectionRefinementLoading(section);
      setDraftError("");
      const token = await getToken();
      if (!token) throw new Error("Please sign in to refine the campaign draft.");

      const response = await fetch(`${API_BASE_URL}/api/onboarding/runs/${encodeURIComponent(runId)}/ai-campaign-draft/refine-section`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ section, instruction }),
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({})) as DraftResponse;
      if (!response.ok || !payload.draft) {
        throw new Error(payload.message || `Could not refine ${section}.`);
      }

      setDraft(payload.draft);
      setSectionRefinementInstructions((current) => ({ ...current, [section]: "" }));
    } catch (error) {
      setDraftError(error instanceof Error ? error.message : `Could not refine ${section}.`);
    } finally {
      setSectionRefinementLoading(null);
    }
  };

 
  const applyTemplate = async (templateId: string) => {
    if (!runId) return;
    try {
      setApplyingTemplate(true);
      setTemplateError("");
      const token = await getToken();
      if (!token) throw new Error("Please sign in to select a campaign template.");
      const response = await fetch(`${API_BASE_URL}/api/onboarding/runs/${encodeURIComponent(runId)}/ai-campaign-draft`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ templateId }),
      });
      const payload = await response.json().catch(() => ({})) as DraftResponse;
      if (!response.ok || !payload.draft) throw new Error(payload.message || "The campaign template could not be applied.");
      setDraft(payload.draft);
      setSelectedTemplateId(templateId);
    } catch (error) {
      setTemplateError(error instanceof Error ? error.message : "Unable to apply the selected campaign template.");
    } finally {
      setApplyingTemplate(false);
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
  const goal = blueprint?.strategy.primaryGoal === "UNKNOWN" ? "Choose during review" : statusLabel(blueprint?.strategy.primaryGoal);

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
            href={afterConnections ? `/onboarding/assets?onboardingRunId=${encodeURIComponent(runId)}` : `/onboarding/beginner?onboardingRunId=${encodeURIComponent(runId)}`}
            className="text-sm font-medium text-slate-500 hover:text-slate-900"
          >
            {afterConnections ? "← Back to Connectivity" : "← Back to Business Details"}
          </Link>
          <span className="rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800">{afterConnections ? "Step 3 of 3 · Campaign preview" : "Campaign preview"}</span>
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
        </header>

        {pageError && <div role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{pageError}</div>}

        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-violet-700">Option A · AI-generated campaign blueprint</p>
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
              {draftError}
              <p className="mt-2 text-xs">Your business details and connected accounts remain saved. The onboarding flow does not restart or replace an AI generation.</p>
              {draft && <p className="mt-2 text-xs text-amber-900">Your previously saved campaign draft is preserved and will remain unchanged.</p>}
            </div>
          )}

          {blueprint && profile && (
            <div className="mt-5 space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-violet-100 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-violet-800">AI draft · Not published</span>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-700">{statusLabel(blueprint.status)}</span>
                <span className="text-xs text-slate-500">Goal: {goal}</span>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-4">
                  <h3 className="text-sm font-bold text-slate-900">Campaign strategy</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-700">{blueprint.strategy.summary}</p>
                  {blueprint.strategy.funnelStage && <p className="mt-2 text-xs text-slate-500">Funnel stage: {statusLabel(blueprint.strategy.funnelStage)}</p>}
                  <p className="mt-1 text-xs text-slate-500">Research: {statusLabel(blueprint.research.status)} · Targeting: {statusLabel(blueprint.targeting.geoStatus)}</p>
                </div>
                <div className="rounded-xl border border-slate-200 p-4">
                  <h3 className="text-sm font-bold text-slate-900">Business understanding</h3>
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
                  <div className="mt-4 border-t border-slate-200 pt-3">
                    <label htmlFor="refine-targeting-instruction" className="block text-[11px] font-semibold text-slate-800">Refine targeting with AI</label>
                    <textarea
                      id="refine-targeting-instruction"
                      value={sectionRefinementInstructions.targeting}
                      onChange={(event) => setSectionRefinementInstructions((current) => ({ ...current, targeting: event.target.value }))}
                      maxLength={500}
                      rows={2}
                      placeholder="Example: focus the proposal on the cities where our service team can respond quickly."
                      className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs leading-5 text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] text-slate-500">Only targeting is updated. Geo resources must still be confirmed and resolved.</span>
                      <button
                        type="button"
                        onClick={() => void refineBlueprintSection("targeting")}
                        disabled={sectionRefinementLoading !== null || sectionRefinementInstructions.targeting?.trim().length < 8}
                        className="rounded-md bg-blue-600 px-3 py-2 text-[10px] font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {sectionRefinementLoading === "targeting" ? "Refining…" : "Refine targeting"}
                      </button>
                    </div>
                  </div>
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
                                <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${providerFieldStateTone(providerDraft.status)}`}>
                                  {statusLabel(providerDraft.status)}
                                </span>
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
                                          <div className="flex flex-wrap items-start justify-between gap-2">
                                            <h5 className="text-[11px] font-semibold leading-4 text-slate-800">
                                              {field.label}
                                            </h5>
                                            <div className="flex flex-wrap justify-end gap-1">
                                              <span className={`rounded-full px-2 py-0.5 text-[9px] font-semibold ${providerFieldStateTone(field.state)}`}>
                                                {statusLabel(field.state)}
                                              </span>
                                              <span className={`rounded-full px-2 py-0.5 text-[9px] font-semibold ${field.required ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-500"}`}>
                                                {field.required ? "Required" : "Optional"}
                                              </span>
                                            </div>
                                          </div>
                                          <p className="mt-2 break-words text-xs leading-5 text-slate-900">{providerFieldValueLabel(field, currencyCode)}</p>
                                          <div className="mt-2 flex flex-wrap gap-1.5">
                                            <span className="rounded-md bg-slate-100 px-2 py-1 text-[9px] font-medium text-slate-600">
                                              {providerFieldRequirementLabel(field.requirement, field)}
                                            </span>
                                            <span className="rounded-md bg-blue-50 px-2 py-1 text-[9px] font-medium text-blue-700">
                                              {providerFieldSourceLabel(field.source)}
                                            </span>
                                          </div>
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
                        <p className="mt-1 text-[11px] leading-5 text-slate-600">Checks the saved provider configuration and account prerequisites. This does not create or modify campaigns.</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void runProviderPreflight()}
                        disabled={providerPreflightLoading || resolvingAccounts}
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

              <div className="rounded-xl border border-slate-200 p-4">
                <h3 className="text-sm font-bold text-slate-900">Draft messaging</h3>
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  {(blueprint.messaging.headlines ?? []).slice(0, 4).map((headline, index) => <div key={index} className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Headline {index + 1}</p><p className="mt-1 text-sm font-semibold text-slate-900">{headline}</p></div>)}
                  {(blueprint.messaging.primaryTexts ?? []).slice(0, 2).map((text, index) => <div key={`text-${index}`} className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Primary text {index + 1}</p><p className="mt-1 text-sm leading-5 text-slate-700">{text}</p></div>)}
                  {(blueprint.messaging.descriptions ?? []).slice(0, 2).map((description, index) => <div key={`description-${index}`} className="rounded-lg bg-slate-50 p-3"><p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Description {index + 1}</p><p className="mt-1 text-sm leading-5 text-slate-700">{description}</p></div>)}
                </div>
                <div className="mt-4 border-t border-slate-200 pt-3">
                  <label htmlFor="refine-messaging-instruction" className="block text-[11px] font-semibold text-slate-800">Refine messaging with AI</label>
                  <textarea
                    id="refine-messaging-instruction"
                    value={sectionRefinementInstructions.messaging}
                    onChange={(event) => setSectionRefinementInstructions((current) => ({ ...current, messaging: event.currentTarget.value }))}
                    maxLength={500}
                    rows={2}
                    placeholder="Example: make the copy clearer and more direct while keeping every claim supported by our business details."
                    className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs leading-5 text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] text-slate-500">Only messaging is updated. Provider-specific fields still need advertiser review.</span>
                    <button
                      type="button"
                      onClick={() => void refineBlueprintSection("messaging")}
                      disabled={sectionRefinementLoading !== null || sectionRefinementInstructions.messaging?.trim().length < 8}
                      className="rounded-md bg-blue-600 px-3 py-2 text-[10px] font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {sectionRefinementLoading === "messaging" ? "Refining…" : "Refine messaging"}
                    </button>
                  </div>
                </div>
              </div>


              {profile && (
                <AiCreativeStudio
                  runId={runId}
                  businessName={profile.businessName}
                  initialCreative={draft.aiCreative}
                  initialGeneration={draft.creativeGeneration}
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

        <section className="mb-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-blue-700">Option B · Existing catalog</p>
              <h2 className="mt-1 text-xl font-bold text-slate-950">Campaign templates for your business</h2>
              <p className="mt-1 text-xs leading-5 text-slate-500">These are existing AdSyntra templates, ranked for your Business Profile. They are suggestions, not newly AI-authored campaigns.</p>
            </div>
            {loadingTemplates && <span className="text-xs text-slate-500">Finding relevant templates…</span>}
          </div>
          {templateError && <p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900">{templateError}</p>}
          {!loadingTemplates && templates.length === 0 && !templateError && <p className="mt-4 text-sm text-slate-500">No matching catalog templates were returned. The AI draft above is separate and remains available.</p>}
          {templates.length > 0 && (
            <div className="mt-5 grid gap-3 md:grid-cols-2">
              {templates.map((template) => {
                const recommendation = recommendations.find((item) => item.templateId === template.id);
                return (
                  <article key={template.id} className="rounded-xl border border-slate-200 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900">{template.name}</span>
                      <span className={selectedTemplateId === template.id ? "rounded-full bg-emerald-100 px-2 py-1 text-[10px] font-semibold text-emerald-800" : "rounded-full bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-800"}>
                        {selectedTemplateId === template.id ? "Selected template" : "Template suggestion"}
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-5 text-slate-600">{template.description}</p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] text-slate-600">{statusLabel(template.objective)}</span>
                      {template.providers.map((provider) => <span key={provider} className="rounded-md bg-slate-100 px-2 py-1 text-[10px] text-slate-600">{labelProvider(provider)}</span>)}
                    </div>
                    {recommendation?.fitReason && <p className="mt-3 text-xs leading-5 text-slate-700"><strong>Why it may fit:</strong> {recommendation.fitReason}</p>}
                    {recommendation?.requiredInputs?.length ? <p className="mt-2 text-[11px] leading-5 text-slate-500">Before launch: {recommendation.requiredInputs.slice(0, 4).join(", ")}</p> : null}
                    <button
                      type="button"
                      disabled={applyingTemplate}
                      onClick={() => void applyTemplate(template.id)}
                      className="mt-4 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
                    >
                      {selectedTemplateId === template.id ? "Use selected template" : "Use this template"}
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Link
            href={afterConnections ? `/onboarding/assets?onboardingRunId=${encodeURIComponent(runId)}` : `/onboarding/beginner?onboardingRunId=${encodeURIComponent(runId)}`}
            className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            {afterConnections ? "Back to Connectivity" : "Back to Business Details"}
          </Link>
          <button type="button" onClick={() => void (afterConnections ? finishOnboarding() : continueToConnections())} disabled={continuing || resolvingAccounts || generating} className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60">
            {continuing ? (afterConnections ? "Opening Campaign Creation…" : "Opening account setup…") : afterConnections ? "Finish onboarding · Go to Campaign Creation" : "Continue to account connections"}
          </button>
        </div>
        {afterConnections && draft && (
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={() => void finishOnboarding(true)}
              disabled={continuing || resolvingAccounts || generating}
              className="rounded-xl border border-blue-300 bg-white px-5 py-3 text-sm font-semibold text-blue-800 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {continuing ? "Opening Campaign Builder…" : "Continue this AI draft in Campaign Builder"}
            </button>
          </div>
        )}
        <p className="mt-4 text-center text-xs leading-5 text-slate-500">{afterConnections ? "Your AI draft is saved. Continue to Campaign Creation to start fresh, or open this draft directly in Campaign Builder. This preview never edits or publishes a provider campaign." : "The AI blueprint is saved on this onboarding run. Existing catalog templates are shown as separate suggestions and can be revisited later. No ad campaign is created or published."}</p>
      </div>
    </main>
  );
}
