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
  brandName?: string;
  productPriceRange?: string;
  monthlyAdBudget?: number;
  targetLocations?: string[];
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

type DraftEditorValue = string | number | boolean | string[];

const PRIVATE_PROVIDER_UPLOAD_FIELDS = new Set([
  "adCreativeDraft.imageAssets.marketingImageAssetResourceNames",
  "adCreativeDraft.imageAssets.squareMarketingImageAssetResourceNames",
  "assetGroups[0].landscapeMarketingImages",
  "assetGroups[0].squareMarketingImages",
  "assetGroups[0].mediaAssets.logoAssetResourceNames",
  "assetGroups[0].mediaAssets.landscapeLogoAssetResourceNames",
  "campaign.branding.logoAssetResourceNames",
  "campaign.branding.landscapeLogoAssetResourceNames",
  "ads[0].creative.image",
]);

type OnboardingPrivateImageAsset = Pick<
  LibraryAsset,
  "id" | "name" | "kind" | "mimeType" | "width" | "height" | "aspectRatio" | "contentUrl"
>;

function ProviderDraftFieldEditor({
  field,
  saving,
  onSave,
  privateImageAssets,
  uploadingAsset,
  onUploadPrivateAsset,
}: {
  field: ProviderDraftFieldView;
  saving: boolean;
  onSave: (value: ProviderDraftFieldView["value"]) => void;
  privateImageAssets: OnboardingPrivateImageAsset[];
  uploadingAsset: boolean;
  onUploadPrivateAsset: (assetId: string) => void;
}) {
  const arrayField = Array.isArray(field.value) || /(?:headlines|descriptions|keywords|positive|negative|themes|audiences|locations|geoLocations|GeoTargetConstants|ResourceIds|languages|locales|genders|Statuses|Years|finalUrls|videos|specialAdCategories|specialAdCategoryCountries|publisherPlatforms|Positions|devicePlatforms|audienceSignals|flexibleSpec)$/i.test(field.path);
  const booleanField = typeof field.value === "boolean" || field.path === "campaign.brandGuidelinesEnabled" || field.path.startsWith("campaign.assetAutomation.") || field.path.endsWith(".deviceExpansion") || field.path.startsWith("adSets[0].advantageAudience.");
  const numberField = typeof field.value === "number" || /(?:budget\.amount|dailyBudgetAmount|lifetimeBudgetAmount|targetCpa|targetRoas|cpcBidCeiling|targetCpc|defaultCpc|defaultCpmBidAmount|bidAmountInput|roasAverageFloor|ageMin|ageMax|advantageAgeRangeMin|advantageAgeRangeMax)$/.test(field.path);
  const choices = field.options?.length ? field.options : (field.constraints?.acceptedValues ?? []).map((value) => ({ value, label: value.replaceAll("_", " ") }));
  const [value, setValue] = useState<DraftEditorValue>(Array.isArray(field.value) ? field.value : field.value === null ? arrayField ? [] : "" : field.value);
  const [selectedPrivateAssetId, setSelectedPrivateAssetId] = useState("");
  const allowsPrivateUpload = PRIVATE_PROVIDER_UPLOAD_FIELDS.has(field.path);
  const requiresLogoAsset = field.path.toLowerCase().includes("logo");
  const privateAssetChoices = privateImageAssets.filter((asset) =>
    requiresLogoAsset ? asset.kind === "LOGO" : asset.kind === "IMAGE" || (field.path === "ads[0].creative.image" && asset.kind === "LOGO"),
  );

  useEffect(() => {
    setValue(Array.isArray(field.value) ? field.value : field.value === null ? arrayField ? [] : "" : field.value);
  }, [field.path, field.value, arrayField]);
  const firstPrivateAssetId = privateAssetChoices[0]?.id ?? "";
  useEffect(() => {
    setSelectedPrivateAssetId(firstPrivateAssetId);
  }, [field.path, firstPrivateAssetId]);

  const canEditDraftField = field.editable &&
    !(field.requirement === "ACCOUNT_LOOKUP_REQUIRED" && !field.options?.length);
  const privateUploadPanel = allowsPrivateUpload && field.requirement === "ACCOUNT_LOOKUP_REQUIRED" && !["CONDITIONAL", "NOT_APPLICABLE"].includes(field.state) ? (
    <div className="mt-3 rounded-md border border-sky-200 bg-sky-50 p-2">
      <p className="text-[10px] font-semibold text-slate-800">Upload from your private Asset Library</p>
      <p className="mt-1 text-[9px] leading-4 text-slate-600">Uploads this image to the connected provider account and attaches the returned resource to this draft. It does not create a campaign.</p>
      {privateAssetChoices.length > 0 ? (
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <select
            value={selectedPrivateAssetId}
            onChange={(event) => setSelectedPrivateAssetId(event.currentTarget.value)}
            className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 py-2 text-[10px] text-slate-800"
          >
            {privateAssetChoices.map((asset) => (
              <option key={asset.id} value={asset.id}>
                {asset.name} · {asset.kind}{asset.width && asset.height ? " · " + asset.width + "×" + asset.height : ""}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => selectedPrivateAssetId && onUploadPrivateAsset(selectedPrivateAssetId)}
            disabled={!selectedPrivateAssetId || uploadingAsset}
            className="rounded-md border border-sky-700 bg-white px-3 py-2 text-[10px] font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
          >
            {uploadingAsset ? "Uploading…" : "Upload to account"}
          </button>
        </div>
      ) : (
        <p className="mt-2 text-[9px] text-slate-600">No compatible private image assets are available. Add an IMAGE or LOGO asset to the Asset Library first.</p>
      )}
    </div>
  ) : null;

  if (!canEditDraftField) {
    return privateUploadPanel ? <div className="mt-2">{privateUploadPanel}</div> : null;
  }

  const save = () => {
    if (arrayField) {
      const values = Array.isArray(value) ? value : String(value).split(String.fromCharCode(10)).map((item) => item.trim()).filter(Boolean);
      onSave(values);
    } else if (booleanField) {
      onSave(value === true || value === "true");
    } else if (numberField) {
      const parsed = typeof value === "number" ? value : Number(value);
      onSave(String(value).trim() === "" || !Number.isFinite(parsed) ? null : parsed);
    } else {
      onSave(String(value).trim() || null);
    }
  };

  return (
    <div className="mt-2 rounded-md border border-slate-200 bg-white p-2">
      {choices.length > 0 ? (
        <select
          multiple={arrayField}
          size={arrayField ? Math.min(5, Math.max(2, choices.length)) : 1}
          value={arrayField ? (Array.isArray(value) ? value : []) : String(value)}
          onChange={(event) => setValue(arrayField ? Array.from(event.currentTarget.selectedOptions, (option) => option.value) : event.currentTarget.value)}
          className="w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-[11px] text-slate-800"
        >
          {!arrayField && <option value="">Choose an option…</option>}
          {choices.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      ) : arrayField ? (
        <textarea
          rows={3}
          value={Array.isArray(value) ? value.join(String.fromCharCode(10)) : String(value)}
          onChange={(event) => setValue(event.currentTarget.value)}
          placeholder="Enter one value per line"
          className="w-full rounded-md border border-slate-300 px-2 py-2 text-[11px] text-slate-800"
        />
      ) : booleanField ? (
        <select value={String(value)} onChange={(event) => setValue(event.currentTarget.value)} className="w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-[11px] text-slate-800">
          <option value="">Choose…</option><option value="true">Yes</option><option value="false">No</option>
        </select>
      ) : numberField ? (
        <input type="number" step="any" value={String(value)} onChange={(event) => setValue(event.currentTarget.value === "" ? "" : Number(event.currentTarget.value))} className="w-full rounded-md border border-slate-300 px-2 py-2 text-[11px] text-slate-800" />
      ) : (
        <input type="text" value={String(value)} onChange={(event) => setValue(event.currentTarget.value)} className="w-full rounded-md border border-slate-300 px-2 py-2 text-[11px] text-slate-800" />
      )}
      {arrayField && choices.length > 0 && <p className="mt-1 text-[9px] text-slate-500">Use Ctrl (Windows/Linux) or Command (Mac) to select multiple options.</p>}
      <div className="mt-2 flex justify-end">
        <button type="button" onClick={save} disabled={saving} className="rounded-md bg-blue-600 px-3 py-1.5 text-[10px] font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
          {saving ? "Saving…" : field.requiresConfirmation ? "Confirm and save" : "Save field"}
        </button>
      </div>
      {privateUploadPanel}
    </div>
  );
}
export default function OnboardingAiCampaignPage() {
  const router = useRouter();
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [runId, setRunId] = useState("");
  const [afterConnections, setAfterConnections] = useState(false);
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [draft, setDraft] = useState<DraftEnvelope | null>(null);
  const [templates, setTemplates] = useState<CampaignStarterTemplate[]>([]);
  const [recommendations, setRecommendations] = useState<CampaignTemplateRecommendation[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [continuing, setContinuing] = useState(false);
  const [resolvingAccounts, setResolvingAccounts] = useState(false);
  const [providerPreflightLoading, setProviderPreflightLoading] = useState(false);
  const [providerDraftSavingPath, setProviderDraftSavingPath] = useState("");
  const [providerDraftSaveError, setProviderDraftSaveError] = useState("");
  const [providerDraftUploadingPath, setProviderDraftUploadingPath] = useState("");
  const [providerDraftUploadError, setProviderDraftUploadError] = useState("");
  const [providerDraftUploadNotice, setProviderDraftUploadNotice] = useState("");
  const [privateImageAssets, setPrivateImageAssets] = useState<OnboardingPrivateImageAsset[]>([]);
  const [sectionRefinementInstructions, setSectionRefinementInstructions] = useState<{ targeting: string; messaging: string }>({
    targeting: "",
    messaging: "",
  });
  const [sectionRefinementLoading, setSectionRefinementLoading] = useState<"targeting" | "messaging" | null>(null);
  const [sectionRefinementError, setSectionRefinementError] = useState("");
  const [sectionRefinementNotice, setSectionRefinementNotice] = useState("");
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

        if (afterConnections) {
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
            setProviderDraftSaveError(resolveError instanceof Error ? resolveError.message : "Unable to resolve selected advertising accounts.");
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

  const finishOnboarding = async () => {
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
      router.push("/dashboard/campaigns/start");
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Unable to finish onboarding.");
    } finally {
      setContinuing(false);
    }
  };

  const saveProviderDraftField = async (
    provider: string,
    fieldPath: string,
    value: string | number | boolean | string[] | null,
  ) => {
    if (provider !== "googleAds" && provider !== "metaAds") return;
    try {
      setProviderDraftSavingPath(fieldPath);
      setProviderDraftSaveError("");
      setProviderPreflight(null);
      const token = await getToken();
      if (!token) throw new Error("Please sign in to save provider configuration.");
      const response = await fetch(`${API_BASE_URL}/api/onboarding/runs/${encodeURIComponent(runId)}/provider-draft`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ provider, fieldPath, value }),
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({})) as DraftResponse;
      if (!response.ok || !payload.draft) {
        throw new Error(payload.message || `Unable to save ${fieldPath} (HTTP ${response.status}).`);
      }
      setDraft(payload.draft);
    } catch (error) {
      setProviderDraftSaveError(error instanceof Error ? error.message : "Unable to save this provider selection.");
    } finally {
      setProviderDraftSavingPath("");
    }
  };
  const uploadPrivateAssetToProvider = async (provider: string, fieldPath: string, assetId: string) => {
    if (provider !== "googleAds" && provider !== "metaAds") return;
    const asset = privateImageAssets.find((item) => item.id === assetId);
    if (!asset) return;
    const providerLabel = provider === "googleAds" ? "Google Ads" : "Meta Ads";
    const confirmed = window.confirm(
      "Upload " + asset.name + " to the currently selected " + providerLabel + " account? This creates a provider media asset only; it does not create or modify a campaign.",
    );
    if (!confirmed) return;
    try {
      setProviderDraftUploadingPath(fieldPath);
      setProviderDraftUploadError("");
      setProviderDraftUploadNotice("");
      setProviderPreflight(null);
      const token = await getToken();
      if (!token) throw new Error("Please sign in before uploading provider media.");
      const response = await fetch(
        API_BASE_URL + "/api/onboarding/runs/" + encodeURIComponent(runId) + "/provider-draft/assets/upload",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + token,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ provider, fieldPath, assetId, confirm: true }),
          cache: "no-store",
        },
      );
      const payload = await response.json().catch(() => ({})) as DraftResponse & { warning?: string; notice?: string };
      if (!response.ok || !payload.draft) {
        throw new Error(payload.message || "Provider media upload failed (HTTP " + response.status + ").");
      }
      setDraft(payload.draft);
      setProviderDraftUploadNotice(payload.notice || "The media asset was uploaded and selected in the provider draft.");
      if (payload.warning) {
        setProviderDraftUploadError("The provider upload succeeded, but Asset Library synchronization needs attention: " + payload.warning);
      }
    } catch (error) {
      setProviderDraftUploadError(error instanceof Error ? error.message : "Unable to upload this image to the selected provider account.");
    } finally {
      setProviderDraftUploadingPath("");
    }
  };

  const refineBlueprintSection = async (section: "targeting" | "messaging") => {
    const instruction = sectionRefinementInstructions[section].trim();
    if (instruction.length < 8 || instruction.length > 500) {
      setSectionRefinementError("Enter a refinement instruction between 8 and 500 characters.");
      return;
    }
    try {
      setSectionRefinementLoading(section);
      setSectionRefinementError("");
      setSectionRefinementNotice("");
      setProviderPreflight(null);
      const token = await getToken();
      if (!token) throw new Error("Please sign in before refining the AI campaign draft.");
      const response = await fetch(
        API_BASE_URL + "/api/onboarding/runs/" + encodeURIComponent(runId) + "/ai-campaign-draft/refine-section",
        {
          method: "POST",
          headers: {
            Authorization: "Bearer " + token,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ section, instruction }),
          cache: "no-store",
        },
      );
      const payload = await response.json().catch(() => ({})) as DraftResponse & { notice?: string; message?: string };
      if (!response.ok || !payload.draft) {
        throw new Error(payload.message || "AI section refinement failed (HTTP " + response.status + ").");
      }
      setDraft(payload.draft);
      setSectionRefinementInstructions((current) => ({ ...current, [section]: "" }));
      setSectionRefinementNotice(payload.notice || "The " + section + " section was refined and saved.");
    } catch (error) {
      setSectionRefinementError(error instanceof Error ? error.message : "Unable to refine this AI campaign section.");
    } finally {
      setSectionRefinementLoading(null);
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
            This is a read-only preview of your saved AI campaign draft. Finish onboarding to open Campaign Creation, where you can continue with this draft or start a new campaign. Editing belongs in the main campaign builder, not this preview. Nothing is created or published here. Unsupported campaign types remain planning-only.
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

          {blueprint && (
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
                      onChange={(event) => setSectionRefinementInstructions((current) => ({ ...current, targeting: event.currentTarget.value }))}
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
                        disabled={sectionRefinementLoading !== null || sectionRefinementInstructions.targeting.trim().length < 8}
                        className="rounded-md bg-blue-600 px-3 py-2 text-[10px] font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {sectionRefinementLoading === "targeting" ? "Refining…" : "Refine targeting"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {draft.providerDrafts?.providers && (
                <section className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">Provider-specific draft configuration</h3>
                      <p className="mt-1 text-xs leading-5 text-slate-500">
                        Contract {draft.providerDrafts.contractVersion} · Capability registry {draft.providerDrafts.registryVersion}. These fields are a reviewed draft plan, not a provider create request.
                      </p>
                    </div>
                    <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-800">No provider changes</span>
                  </div>
                  <div className="mt-4 grid gap-3 lg:grid-cols-2">
                    {Object.entries(draft.providerDrafts.providers).map(([provider, providerDraft]) => {
                      const blockingCount = providerDraft.fields.filter((item) => item.blocking).length;
                      const missingCount = providerDraft.fields.filter((item) => item.required && (item.state === "MISSING" || item.state === "LOOKUP_PENDING")).length;
                      return (
                        <article key={provider} className="rounded-lg border border-slate-200 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h4 className="text-xs font-bold text-slate-900">{labelProvider(provider)} · {providerDraft.label || providerDraft.campaignType || "No campaign type"}</h4>
                            <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-700">{statusLabel(providerDraft.status)}</span>
                          </div>
                          <p className="mt-2 text-[11px] text-slate-500">
                            API {providerDraft.apiVersion} · {providerDraft.resourceHierarchy.join(" → ")}
                          </p>
                          <p className="mt-1 text-[11px] text-slate-600">
                            {blockingCount} blocking fields · {missingCount} required inputs/lookups pending · Live create: {statusLabel(providerDraft.liveCreateScope)}
                          </p>
                          {providerDraft.readiness && (
                            <p className="mt-1 text-[11px] font-medium text-slate-700">
                              Readiness: {statusLabel(providerDraft.readiness.state)} · {providerDraft.readiness.confirmationFieldPaths.length} AI/profile suggestions need confirmation · {providerDraft.readiness.lookupPendingFieldPaths.length} account lookups pending
                            </p>
                          )}
                          {providerDraft.reasons.length > 0 && (
                            <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] leading-5 text-amber-800">
                              {providerDraft.reasons.map((reason, index) => <li key={index}>{reason}</li>)}
                            </ul>
                          )}
                          <details className="mt-3">
                            <summary className="cursor-pointer text-xs font-semibold text-blue-700">View all {providerDraft.fields.length} provider fields</summary>
                            <div className="mt-2 space-y-2">
                              {providerDraft.fields.map((item) => {
                                const resourceOptions = item.options ?? [];
                                const fieldValue = item.value === null
                                  ? ""
                                  : Array.isArray(item.value)
                                    ? item.value.join("\n")
                                    : String(item.value);
                                return (
                                  <div key={item.path} className="rounded-md bg-slate-50 p-2">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <p className="text-[11px] font-semibold text-slate-800">{item.label}{item.required ? " *" : ""}</p>
                                      <span className="text-[10px] font-medium text-slate-500">{statusLabel(item.state)} · {statusLabel(item.requirement)}{""}</span>
                                    </div>
                                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-600">
                                      <span className="rounded bg-white px-1.5 py-0.5">
                                        Source: {({
                                          AI_BLUEPRINT: "AI-generated",
                                          BUSINESS_PROFILE: "Business Profile",
                                          USER_INPUT: "You",
                                          PROVIDER_REGISTRY: "AdSyntra rules",
                                          ACCOUNT_LOOKUP: "Connected account",
                                          NONE: "Not supplied",
                                        } as Record<string, string>)[item.source ?? "NONE"]}
                                      </span>
                                      
                                      {item.evidenceIds?.map((evidenceId) => (
                                        <span key={evidenceId} className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-blue-800" title="Trusted evidence reference">
                                          Evidence: {evidenceId}
                                        </span>
                                      ))}
                                    </div>
                                    <p className="mt-1 break-words text-[10px] text-slate-600">
                                      {item.value === null ? "Not provided" : Array.isArray(item.value) ? (item.value.length ? item.value.map((value) => resourceOptions.find((option) => option.value === value)?.label ?? value).join(", ") : "No items yet") : resourceOptions.find((option) => option.value === String(item.value))?.label ?? String(item.value)}
                                    </p>
                                    <ProviderDraftFieldEditor
                                      field={item}
                                      saving={providerDraftSavingPath === item.path}
                                      onSave={(nextValue) => void saveProviderDraftField(provider, item.path, nextValue)}
                                      privateImageAssets={privateImageAssets}
                                      uploadingAsset={providerDraftUploadingPath === item.path}
                                      onUploadPrivateAsset={(assetId) => void uploadPrivateAssetToProvider(provider, item.path, assetId)}
                                    />
                                    {item.validationMessages?.map((message, index) => <p key={index} className="mt-1 text-[10px] font-medium leading-4 text-rose-700">{message}</p>)}
                                    {item.note && <p className="mt-1 text-[10px] leading-4 text-slate-500">{item.note}</p>}
                                  </div>
                                );
                              })}
                            </div>
                          </details>
                        </article>
                      );
                    })}
                  </div>
                  {providerDraftSaveError && <p role="alert" className="mt-3 rounded-md bg-rose-50 p-2 text-[11px] leading-5 text-rose-800">{providerDraftSaveError}</p>}
                  {sectionRefinementError && <p role="alert" className="mt-2 rounded-md bg-rose-50 p-2 text-[11px] leading-5 text-rose-800">{sectionRefinementError}</p>}
                  {sectionRefinementNotice && <p role="status" className="mt-2 rounded-md bg-emerald-50 p-2 text-[11px] leading-5 text-emerald-800">{sectionRefinementNotice}</p>}
                  {providerDraftUploadError && <p role="alert" className="mt-2 rounded-md bg-rose-50 p-2 text-[11px] leading-5 text-rose-800">{providerDraftUploadError}</p>}
                  {providerDraftUploadNotice && <p role="status" className="mt-2 rounded-md bg-emerald-50 p-2 text-[11px] leading-5 text-emerald-800">{providerDraftUploadNotice}</p>}
                  <p className="mt-3 text-[11px] leading-5 text-slate-500">
                    AI recommendations and connected-account resources are shown here for preview only. Continue with this draft from Campaign Creation to review and edit supported fields in the main campaign builder. Account IDs, currency, time zone and provider-owned resource IDs are resolved from authenticated connected accounts; values requiring advertiser input remain clearly marked.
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
                      disabled={sectionRefinementLoading !== null || sectionRefinementInstructions.messaging.trim().length < 8}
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
              <div className="rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                Budget: {blueprint.campaignDefaults.dailyBudgetMinor === null ? "Not set" : `${blueprint.campaignDefaults.dailyBudgetMinor} minor currency units`} · Currency: {blueprint.campaignDefaults.currencyCode || "Waiting for real account currency"} · Schedule: {blueprint.campaignDefaults.startDate || "Not set"}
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
                      <span className="rounded-full bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-800">Template suggestion</span>
                    </div>
                    <p className="mt-2 text-xs leading-5 text-slate-600">{template.description}</p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] text-slate-600">{statusLabel(template.objective)}</span>
                      {template.providers.map((provider) => <span key={provider} className="rounded-md bg-slate-100 px-2 py-1 text-[10px] text-slate-600">{labelProvider(provider)}</span>)}
                    </div>
                    {recommendation?.fitReason && <p className="mt-3 text-xs leading-5 text-slate-700"><strong>Why it may fit:</strong> {recommendation.fitReason}</p>}
                    {recommendation?.requiredInputs?.length ? <p className="mt-2 text-[11px] leading-5 text-slate-500">Before launch: {recommendation.requiredInputs.slice(0, 4).join(", ")}</p> : null}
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
        <p className="mt-4 text-center text-xs leading-5 text-slate-500">{afterConnections ? "Your AI draft is saved. Campaign Creation will offer Continue with this draft or Start a new campaign. This preview never edits or publishes a provider campaign." : "The AI blueprint is saved on this onboarding run. Existing catalog templates are shown as separate suggestions and can be revisited later. No ad campaign is created or published."}</p>
      </div>
    </main>
  );
}
