"use client";

import { useAuth } from "@clerk/nextjs";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { getClientApiBaseUrl } from "@/lib/api-base-url";

import type {
  AiCampaignCreativeDraft,
  AiCampaignCreativeGeneration,
  AiCampaignCreativePlatform,
} from "./ai-creative-studio.types";

const API_BASE_URL = getClientApiBaseUrl();

interface Props {
  runId: string;
  businessName: string;
  initialCreative?: AiCampaignCreativeDraft;
  initialGeneration?: AiCampaignCreativeGeneration;
  canAutoGenerate?: boolean;
  onDraftUpdated: (draft: unknown) => void;
}

interface ApiResponse {
  message?: string;
  code?: string;
  draft?: unknown;
  creative?: AiCampaignCreativeDraft;
}

type GooglePreviewPlacement = "SEARCH" | "YOUTUBE" | "DISPLAY" | "DISCOVER" | "GMAIL" | "MAPS";

const GOOGLE_PLACEMENT_LABELS: Record<GooglePreviewPlacement, string> = {
  SEARCH: "Search",
  YOUTUBE: "YouTube",
  DISPLAY: "Display",
  DISCOVER: "Discover",
  GMAIL: "Gmail",
  MAPS: "Maps",
};

function ctaLabel(value: string): string {
  return value.replaceAll("_", " ").toLowerCase().replace(/^./, (character) => character.toUpperCase());
}

function getPreviewAspectRatio(value: string): string {
  const match = value.match(/^(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)$/);
  return match ? `${match[1]} / ${match[2]}` : "1 / 1";
}

function getWebDestination(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function getDisplayUrl(value: string | undefined, businessName: string): string {
  const destination = getWebDestination(value);
  return destination ? new URL(destination).hostname.replace(/^www\./i, "") : businessName;
}

function DestinationAction({
  destinationUrl,
  className,
  children,
}: {
  destinationUrl?: string;
  className: string;
  children: string;
}) {
  return destinationUrl ? (
    <a href={destinationUrl} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
    </a>
  ) : (
    <span className={className} title="Add a website destination to make this button clickable.">
      {children}
    </span>
  );
}

function GoogleCreativePreview({
  placement,
  businessName,
  imageSrc,
  imageError,
  imageAspectRatio,
  headline,
  headlines,
  longHeadline,
  description,
  descriptions,
  primaryText,
  callToAction,
  destinationUrl,
  displayUrl,
}: {
  placement: GooglePreviewPlacement;
  businessName: string;
  imageSrc: string;
  imageError: string;
  imageAspectRatio: string;
  headline: string;
  headlines: string[];
  longHeadline?: string;
  description: string;
  descriptions: string[];
  primaryText: string;
  callToAction: string;
  destinationUrl?: string;
  displayUrl: string;
}) {
  if (placement === "MAPS") {
    return (
      <div className="mx-auto w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="relative grid aspect-[16/7] place-items-center overflow-hidden bg-[#e8eeea]">
          <div aria-hidden="true" className="absolute inset-0 opacity-70 [background-image:linear-gradient(28deg,transparent_46%,white_47%,white_50%,transparent_51%),linear-gradient(145deg,transparent_42%,#c9d8cb_43%,#c9d8cb_46%,transparent_47%),linear-gradient(90deg,transparent_68%,white_69%,white_72%,transparent_73%)]" />
          <span className="relative grid h-10 w-10 place-items-center rounded-full bg-blue-600 text-lg text-white shadow-lg">•</span>
          <span className="absolute left-3 top-3 rounded bg-white px-2 py-1 text-[10px] font-semibold text-slate-700 shadow-sm">Sponsored</span>
        </div>
        <div className="space-y-2 p-4">
          <h4 className="font-semibold text-slate-900">{businessName}</h4>
          <p className="text-sm leading-5 text-slate-600">Maps placement concept</p>
          <p className="rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900">
            Actual Maps delivery requires an eligible location asset; location details are not part of this creative preview.
          </p>
        </div>
      </div>
    );
  }

  if (placement === "SEARCH") {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-4 flex items-center gap-2 text-xs text-slate-600">
          <span className="grid h-7 w-7 place-items-center rounded-full border border-slate-200 text-[10px] font-bold text-slate-600">G</span>
          <span>Search preview</span>
        </div>
        <article className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
            <span className="rounded border border-slate-300 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide">Sponsored</span>
            <span className="truncate">{displayUrl}</span>
          </div>
          <h4 className="text-xl leading-7 text-[#1a0dab]">
            <DestinationAction destinationUrl={destinationUrl} className="hover:underline">
              {(headlines.length ? headlines : [headline]).join(" · ")}
            </DestinationAction>
          </h4>
          <p className="text-sm leading-6 text-[#4d5156]">
            {(descriptions.length ? descriptions : [description]).join(" ")}
          </p>
          <p className="text-xs text-slate-500">Call to action: {ctaLabel(callToAction)}</p>
        </article>
        {imageSrc && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <img src={imageSrc} alt="Saved image asset, not shown in this Search ad preview" className="max-h-44 w-full rounded-lg bg-slate-50 object-contain" />
            <p className="mt-2 text-[10px] leading-4 text-slate-500">Saved image asset. Responsive Search ads are text-only in this preview.</p>
          </div>
        )}
      </div>
    );
  }

  if (placement === "YOUTUBE") {
    return (
      <div className="mx-auto w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="relative grid aspect-video place-items-center overflow-hidden bg-slate-900">
          {imageSrc ? (
            <img src={imageSrc} alt="Image asset shown in a YouTube placement concept" className="absolute inset-0 h-full w-full object-cover" />
          ) : (
            <span className="text-xs text-white/80">{imageError || "Loading generated image…"}</span>
          )}
          <span aria-hidden="true" className="relative grid h-12 w-12 place-items-center rounded-full bg-black/70 text-lg text-white">▶</span>
          <span className="absolute left-3 top-3 rounded bg-black/65 px-2 py-1 text-[10px] font-semibold text-white">Ad</span>
        </div>
        <div className="space-y-2 p-4">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-xs font-bold text-slate-700">{businessName.slice(0, 1).toUpperCase()}</span>
            <span className="truncate text-xs font-medium text-slate-600">{businessName} · Sponsored</span>
          </div>
          <h4 className="font-semibold leading-5 text-slate-900">{longHeadline || headline}</h4>
          <p className="text-xs leading-5 text-slate-600">{description}</p>
          <DestinationAction
            destinationUrl={destinationUrl}
            className="inline-flex rounded-full bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-200"
          >
            {ctaLabel(callToAction)}
          </DestinationAction>
          <p className="text-[10px] leading-4 text-amber-800">Image-based placement concept only. YouTube video delivery needs an eligible video asset or Google-generated video.</p>
        </div>
      </div>
    );
  }

  if (placement === "GMAIL") {
    return (
      <div className="mx-auto w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <span className="text-sm font-medium text-slate-700">Inbox</span>
          <span className="text-[10px] text-slate-400">Gmail placement concept</span>
        </div>
        <div className="flex items-start gap-3 p-4">
          <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-bold text-slate-700">{businessName.slice(0, 1).toUpperCase()}</span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate text-sm font-semibold text-slate-900">{businessName}</p>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">Ad</span>
            </div>
            <h4 className="mt-1 truncate text-sm font-semibold text-slate-800">{headline}</h4>
            <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-600">{primaryText || description}</p>
            {imageSrc && (
              <img src={imageSrc} alt="Image asset in a Gmail placement concept" className="mt-3 max-h-48 w-full rounded-lg object-cover" style={{ aspectRatio: getPreviewAspectRatio(imageAspectRatio) }} />
            )}
            <div className="mt-3 flex items-center justify-between gap-3">
              <span className="truncate text-[10px] text-slate-500">{displayUrl}</span>
              <DestinationAction
                destinationUrl={destinationUrl}
                className="shrink-0 rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
              >
                {ctaLabel(callToAction)}
              </DestinationAction>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (placement === "DISCOVER") {
    return (
      <div className="mx-auto w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 px-4 py-3">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-xs font-bold text-slate-700">{businessName.slice(0, 1).toUpperCase()}</span>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-slate-900">{businessName}</p>
            <p className="text-[10px] text-slate-500">Sponsored · Discover</p>
          </div>
        </div>
        {imageSrc ? (
          <img src={imageSrc} alt="Image asset in a Discover placement concept" className="w-full object-cover" style={{ aspectRatio: getPreviewAspectRatio(imageAspectRatio) }} />
        ) : (
          <div className="grid w-full place-items-center bg-slate-100 text-xs text-slate-500" style={{ aspectRatio: getPreviewAspectRatio(imageAspectRatio) }}>{imageError || "Loading generated image…"}</div>
        )}
        <div className="space-y-2 p-4">
          <h4 className="font-semibold leading-5 text-slate-900">{longHeadline || headline}</h4>
          <p className="line-clamp-2 text-sm leading-5 text-slate-600">{description}</p>
          <DestinationAction
            destinationUrl={destinationUrl}
            className="inline-flex rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            {ctaLabel(callToAction)}
          </DestinationAction>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="relative bg-slate-100" style={{ aspectRatio: getPreviewAspectRatio(imageAspectRatio) }}>
        {imageSrc ? (
          <img src={imageSrc} alt="AI-generated Google display creative" className="h-full w-full object-cover" />
        ) : (
          <div className="grid h-full place-items-center text-xs text-slate-500">{imageError || "Loading generated image…"}</div>
        )}
        <span className="absolute left-3 top-3 rounded bg-white/95 px-2 py-1 text-[10px] font-semibold text-slate-700 shadow-sm">Ad</span>
      </div>
      <div className="space-y-2 p-4">
        <div className="flex items-center gap-2">
          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-bold text-slate-700">{businessName.slice(0, 1).toUpperCase()}</div>
          <p className="truncate text-xs font-medium text-slate-600">{businessName}</p>
        </div>
        <h4 className="text-base font-semibold leading-6 text-slate-900">{longHeadline || headline}</h4>
        <p className="text-sm leading-5 text-slate-600">{descriptions[0] || description}</p>
        <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <span className="truncate text-xs text-slate-500">{displayUrl}</span>
          <DestinationAction
            destinationUrl={destinationUrl}
            className="shrink-0 rounded-full border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {ctaLabel(callToAction)}
          </DestinationAction>
        </div>
      </div>
    </div>
  );
}

export default function AiCreativeStudio({
  runId,
  businessName,
  initialCreative,
  initialGeneration,
  canAutoGenerate = true,
  onDraftUpdated,
}: Props) {
  const { getToken } = useAuth();
  const [creative, setCreative] = useState<AiCampaignCreativeDraft | undefined>(initialCreative);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [errorCode, setErrorCode] = useState("");
  const [imageSrc, setImageSrc] = useState("");
  const [imageError, setImageError] = useState("");
  const [campaignImageSources, setCampaignImageSources] = useState<Record<string, string>>({});
  const [campaignImageErrors, setCampaignImageErrors] = useState<Record<string, string>>({});
  const [previewPlatform, setPreviewPlatform] = useState<AiCampaignCreativePlatform>(
    initialCreative?.previewPlatform ?? initialCreative?.platforms[0] ?? "metaAds",
  );
  const [metaPlacement, setMetaPlacement] = useState<"feed" | "stories" | "reels">("feed");
  const [googlePlacement, setGooglePlacement] = useState<GooglePreviewPlacement>("SEARCH");
  const [selectedCampaignImageAssetId, setSelectedCampaignImageAssetId] = useState(
    initialCreative?.campaignImageAssets?.[0]?.assetId ?? initialCreative?.googleImageAssets?.[0]?.assetId ?? initialCreative?.imageAssetId ?? "",
  );
  const initialRequestStarted = useRef(false);
  const mountedRef = useRef(false);
  const onDraftUpdatedRef = useRef(onDraftUpdated);

  useEffect(() => {
    onDraftUpdatedRef.current = onDraftUpdated;
  }, [onDraftUpdated]);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const generateCreative = useCallback(async () => {
    try {
      setGenerating(true);
      setError("");
      setErrorCode("");
      const token = await getToken();
      if (!token) throw new Error("Please sign in to create your campaign draft.");
      const response = await fetch(
        `${API_BASE_URL}/api/onboarding/runs/${encodeURIComponent(runId)}/ai-creative`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({}),
          cache: "no-store",
        },
      );
      const payload = await response.json().catch(() => ({})) as ApiResponse;
      if (!response.ok || !payload.draft || !payload.creative) {
        if (mountedRef.current) setErrorCode(payload.code ?? "");
        throw new Error(payload.message || `AI creative generation failed (HTTP ${response.status}).`);
      }
      if (!mountedRef.current) return;
      setCreative(payload.creative);
      setPreviewPlatform(payload.creative.previewPlatform ?? payload.creative.platforms[0] ?? "metaAds");
      setSelectedCampaignImageAssetId(
        payload.creative.campaignImageAssets?.[0]?.assetId ?? payload.creative.googleImageAssets?.[0]?.assetId ?? payload.creative.imageAssetId,
      );
      onDraftUpdatedRef.current(payload.draft);
    } catch (generationError) {
      if (mountedRef.current) {
        setError(generationError instanceof Error ? generationError.message : "Unable to create the AI campaign draft.");
      }
    } finally {
      if (mountedRef.current) setGenerating(false);
    }
  }, [getToken, runId]);

  useEffect(() => {
    if (
      initialRequestStarted.current ||
      !canAutoGenerate ||
      initialCreative ||
      initialGeneration?.status === "FAILED"
    ) {
      return;
    }
    initialRequestStarted.current = true;
    void generateCreative();
  }, [canAutoGenerate, generateCreative, initialCreative, initialGeneration?.status]);

  const rateLimitFailure = /Groq copy generation failed \(429\)|AI_PROVIDER_RATE_LIMITED|temporarily rate-?limited|still being generated/i.test(
    error || initialGeneration?.lastError || "",
  ) || errorCode === "AI_CAMPAIGN_CREATIVE_GENERATION_IN_PROGRESS";

  useEffect(() => {
    if (!creative?.imageContentUrl) return;
    const controller = new AbortController();
    let objectUrl = "";
    const loadImage = async () => {
      try {
        const token = await getToken();
        if (!token) throw new Error("Please sign in to view this creative.");
        const url = /^https?:\/\//i.test(creative.imageContentUrl)
          ? creative.imageContentUrl
          : `${API_BASE_URL}${creative.imageContentUrl.startsWith("/") ? "" : "/"}${creative.imageContentUrl}`;
        const response = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("The saved creative image could not be loaded.");
        objectUrl = URL.createObjectURL(await response.blob());
        if (!controller.signal.aborted) setImageSrc(objectUrl);
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setImageError(loadError instanceof Error ? loadError.message : "Unable to display the saved image.");
        }
      }
    };
    void loadImage();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [creative?.imageAssetId, creative?.imageContentUrl, getToken]);

  useEffect(() => {
    const savedCampaignAssets = creative?.campaignImageAssets ?? creative?.googleImageAssets ?? [];
    const additionalAssets = savedCampaignAssets.filter(
      (asset) => asset.assetId !== creative.imageAssetId,
    ) ?? [];
    if (additionalAssets.length === 0) return;

    const controller = new AbortController();
    const objectUrls: string[] = [];
    const loadImages = async () => {
      const token = await getToken();
      if (!token) throw new Error("Please sign in to view the generated Google image assets.");

      const results = await Promise.all(additionalAssets.map(async (asset) => {
        try {
          const url = /^https?:\/\//i.test(asset.imageContentUrl)
            ? asset.imageContentUrl
            : `${API_BASE_URL}${asset.imageContentUrl.startsWith("/") ? "" : "/"}${asset.imageContentUrl}`;
          const response = await fetch(url, {
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store",
            signal: controller.signal,
          });
          if (!response.ok) throw new Error("This generated image could not be loaded.");
          const blob = await response.blob();
          if (controller.signal.aborted) return { assetId: asset.assetId, error: "Image loading cancelled." };
          const objectUrl = URL.createObjectURL(blob);
          objectUrls.push(objectUrl);
          return { assetId: asset.assetId, objectUrl };
        } catch (loadError) {
          return {
            assetId: asset.assetId,
            error: loadError instanceof Error ? loadError.message : "Unable to load this image.",
          };
        }
      }));

      if (controller.signal.aborted) return;
      setCampaignImageSources(Object.fromEntries(
        results.flatMap((result) => result.objectUrl ? [[result.assetId, result.objectUrl]] : []),
      ));
      setCampaignImageErrors(Object.fromEntries(
        results.flatMap((result) => result.error ? [[result.assetId, result.error]] : []),
      ));
    };

    void loadImages().catch((loadError: unknown) => {
      if (!controller.signal.aborted) {
        const message = loadError instanceof Error ? loadError.message : "Unable to load generated Google images.";
        setCampaignImageErrors(Object.fromEntries(additionalAssets.map((asset) => [asset.assetId, message])));
      }
    });
    return () => {
      controller.abort();
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [creative?.campaignImageAssets, creative?.googleImageAssets, creative?.imageAssetId, getToken]);

  const selectedPlatforms = creative?.platforms ?? [];
  const activePlatform = selectedPlatforms.includes(previewPlatform)
    ? previewPlatform
    : selectedPlatforms[0] ?? "metaAds";
  const googlePlacementOptions: GooglePreviewPlacement[] =
    creative?.campaignType === "PERFORMANCE_MAX"
      ? ["SEARCH", "YOUTUBE", "DISPLAY", "DISCOVER", "GMAIL", "MAPS"]
      : creative?.campaignType === "DEMAND_GEN"
        ? ["YOUTUBE", "DISCOVER", "GMAIL"]
        : creative?.campaignType === "SEARCH"
          ? ["SEARCH"]
          : ["DISPLAY"];
  const activeGooglePlacement = googlePlacementOptions.includes(googlePlacement)
    ? googlePlacement
    : googlePlacementOptions[0] ?? "DISPLAY";
  const campaignImageAssets = creative?.campaignImageAssets ?? (creative?.googleImageAssets ?? []).map(
    (asset, assetIndex) => ({
      ...asset,
      platform: "googleAds" as const,
      capabilityId: "legacy-google-image",
      requirementId: "legacy-google-image",
      role: asset.role === "LANDSCAPE" ? "LANDSCAPE_IMAGE" : "SQUARE_IMAGE",
      assetIndex: assetIndex + 1,
    }),
  );
  const visibleCampaignImageAssets = campaignImageAssets.filter(
    (asset) => asset.platform === activePlatform,
  );
  const activeCampaignImageAsset = visibleCampaignImageAssets.find(
    (asset) => asset.assetId === selectedCampaignImageAssetId,
  ) ?? visibleCampaignImageAssets[0];
  const activePreviewImageSrc = activeCampaignImageAsset
    ? activeCampaignImageAsset.assetId === creative?.imageAssetId
      ? imageSrc
      : campaignImageSources[activeCampaignImageAsset.assetId] ?? ""
    : imageSrc;
  const activePreviewImageError = activeCampaignImageAsset
    ? campaignImageErrors[activeCampaignImageAsset.assetId] ?? imageError
    : imageError;
  const activePreviewAspectRatio =
    activeCampaignImageAsset?.imageAspectRatio ?? creative?.imageAspectRatio ?? "1:1";
  const previewFormat = activePlatform === "metaAds"
    ? creative?.metaPack?.format === "CAROUSEL"
      ? "Carousel"
      : "Single image"
    : creative?.campaignType.replaceAll("_", " ") || "Campaign";
  const destinationUrl = getWebDestination(
    activePlatform === "googleAds"
      ? creative?.googlePack?.finalUrl
      : creative?.metaPack?.destinationUrl,
  );
  const displayUrl = getDisplayUrl(
    activePlatform === "googleAds"
      ? creative?.googlePack?.finalUrl
      : creative?.metaPack?.destinationUrl,
    businessName,
  );

  return (
    <section className="ai-campaign-preview mb-7 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 bg-gradient-to-r from-blue-50/80 via-white to-violet-50/60 px-5 py-5 sm:px-7">
        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-blue-700">AI Campaign Draft</p>
        <h2 className="mt-1 text-xl font-bold tracking-tight text-slate-950">Campaign creative preview</h2>
        <p className="mt-1 max-w-3xl text-xs leading-5 text-slate-600">
          One generated image and matching ad copy for {businessName}. This is a preview only; nothing is published.
        </p>
      </div>

      <div className="p-5 sm:p-7">
      {generating && (
        <div className="mt-4 flex items-center gap-3 rounded-xl bg-blue-50 p-3 text-sm text-blue-900">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-200 border-t-blue-700" />
          Preparing your saved campaign creative preview…
        </div>
      )}
      {error && (
        <div role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs leading-5 text-rose-800">
          {error}
          <p className="mt-1">No campaign was published.</p>
        </div>
      )}
      {!creative && !generating && !error && initialGeneration?.status === "SUCCEEDED" && (
        <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
          The campaign draft was generated, but the saved creative preview is not currently available.
        </p>
      )}
      {!creative && !generating && !error && initialGeneration?.status === "FAILED" && (
        <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {initialGeneration.lastError || "The campaign draft creative could not be generated."}
        </p>
      )}
      {!creative && !generating && !error && initialGeneration?.status !== "SUCCEEDED" && initialGeneration?.status !== "FAILED" && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
          {!canAutoGenerate ? (
            <p>
              No advertising platform is selected or recommended for this draft yet. Confirm Google Ads or Meta Ads in Business Details (or add product and website context) so AdSyntra can generate Meta and Google ad previews.
            </p>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p>No generated creative preview is attached to this draft yet.</p>
              <button
                type="button"
                onClick={() => void generateCreative()}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700"
              >
                Generate creative preview
              </button>
            </div>
          )}
        </div>
      )}
      {!creative && !generating && rateLimitFailure && (
        <button
          type="button"
          onClick={() => void generateCreative()}
          className="mt-3 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700"
        >
          Retry AI creative
        </button>
      )}

      {creative && (
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Ad preview</h3>
                <p className="mt-0.5 text-[11px] text-slate-500">See how the draft could appear in a common placement.</p>
              </div>
              <div className="flex flex-wrap gap-1.5" aria-label="Preview advertising platform">
                {selectedPlatforms.map((platform) => {
                  const selected = activePlatform === platform;
                  return (
                    <button
                      key={platform}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setPreviewPlatform(platform)}
                      className={selected
                        ? "rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white"
                        : "rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"}
                    >
                      {platform === "metaAds" ? "Meta Ads" : "Google Ads"}
                    </button>
                  );
                })}
              </div>
            </div>
            {visibleCampaignImageAssets.length > 0 && (
              <div className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/60 p-3">
                <div>
                  <p className="text-xs font-semibold text-slate-900">
                    {activePlatform === "googleAds" ? "Google Ads" : "Meta Ads"} generated image assets
                  </p>
                  <p className="mt-0.5 text-[10px] leading-4 text-slate-600">
                    {visibleCampaignImageAssets.length} images for this campaign format
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {visibleCampaignImageAssets.map((asset) => {
                    const selected = asset.assetId === activeCampaignImageAsset?.assetId;
                    const thumbnail = asset.assetId === creative.imageAssetId
                      ? imageSrc
                      : campaignImageSources[asset.assetId] ?? "";
                    return (
                      <button
                        key={asset.assetId}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setSelectedCampaignImageAssetId(asset.assetId)}
                        className={selected
                          ? "overflow-hidden rounded-lg border-2 border-blue-600 bg-white text-left shadow-sm"
                          : "overflow-hidden rounded-lg border border-slate-200 bg-white text-left hover:border-blue-300"}
                      >
                        {thumbnail ? (
                          <Image
                            src={thumbnail}
                            alt={`${asset.role.replaceAll("_", " ").toLowerCase()} campaign image`}
                            width={600}
                            height={asset.imageAspectRatio === "1.91:1" ? 314 : asset.imageAspectRatio === "9:16" ? 1067 : 600}
                            unoptimized
                            className="w-full object-cover"
                            style={{ aspectRatio: getPreviewAspectRatio(asset.imageAspectRatio) }}
                          />
                        ) : (
                          <span className="grid w-full place-items-center bg-slate-100 text-[10px] text-slate-500" style={{ aspectRatio: getPreviewAspectRatio(asset.imageAspectRatio) }}>
                            {campaignImageErrors[asset.assetId] ? "Image unavailable" : "Loading image…"}
                          </span>
                        )}
                        <span className="block px-2 py-1.5 text-[10px] font-medium text-slate-700">
                          {asset.role.replaceAll("_", " ").toLowerCase()} · {asset.imageAspectRatio}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10px] leading-4 text-slate-600">
                  Generated images are saved in your AdSyntra Asset Library, not uploaded as provider-owned media. Upload/select assets in the connected ad account before campaign creation.
                </p>
              </div>
            )}
            {(creative.assetGenerationWarnings ?? []).length > 0 && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                {creative.assetGenerationWarnings?.join(" ")}
              </p>
            )}
            {activePlatform === "googleAds" && googlePlacementOptions.length > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div>
                  <p className="text-xs font-semibold text-slate-800">
                    {creative.campaignType === "PERFORMANCE_MAX" ? "Performance Max placements" : "Demand Gen placements"}
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-500">Illustrative only; eligibility depends on assets and campaign settings</p>
                </div>
                <div className="flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-white p-1" aria-label="Google ad placement">
                  {googlePlacementOptions.map((placement) => {
                    const selected = activeGooglePlacement === placement;
                    return (
                      <button
                        key={placement}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setGooglePlacement(placement)}
                        className={selected
                          ? "rounded-md bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white"
                          : "rounded-md px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"}
                      >
                        {GOOGLE_PLACEMENT_LABELS[placement]}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {activePlatform === "metaAds" && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div>
                  <p className="text-xs font-semibold text-slate-800">Meta placement</p>
                  <p className="mt-0.5 text-[10px] text-slate-500">Illustrative crop and layout</p>
                </div>
                <div className="flex rounded-lg border border-slate-200 bg-white p-1">
                  {(["feed", "stories", "reels"] as const).map((placement) => {
                    const selected = metaPlacement === placement;
                    return (
                      <button
                        key={placement}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setMetaPlacement(placement)}
                        className={selected
                          ? "rounded-md bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white"
                          : "rounded-md px-3 py-1.5 text-[11px] font-semibold capitalize text-slate-600 hover:bg-slate-100"}
                      >
                        {placement === "stories" ? "Stories" : placement === "reels" ? "Reels" : "Feed"}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activePlatform === "googleAds" ? (
              <GoogleCreativePreview
                placement={activeGooglePlacement}
                businessName={businessName}
                imageSrc={activePreviewImageSrc}
                imageError={activePreviewImageError}
                imageAspectRatio={activePreviewAspectRatio}
                headline={creative.headline}
                headlines={creative.googlePack?.headlines ?? []}
                longHeadline={creative.googlePack?.longHeadlines?.[0]}
                description={creative.description}
                descriptions={creative.googlePack?.descriptions ?? []}
                primaryText={creative.primaryText}
                callToAction={creative.callToAction}
                destinationUrl={destinationUrl}
                displayUrl={displayUrl}
              />
            ) : (
              <div className={metaPlacement !== "feed"
                ? "mx-auto w-full max-w-[330px] overflow-hidden rounded-[2rem] border-[6px] border-slate-900 bg-slate-900 p-1 shadow-xl"
                : "mx-auto w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"}
              >
                <div className={metaPlacement !== "feed"
                  ? "relative isolate overflow-hidden rounded-[1.55rem] bg-slate-800"
                  : "overflow-hidden"}
                  style={metaPlacement !== "feed" ? { aspectRatio: "9 / 16" } : undefined}
                >
                  {activePreviewImageSrc ? (
                    <img
                      src={activePreviewImageSrc}
                      alt="AI-generated Meta campaign creative"
                      className={metaPlacement !== "feed"
                        ? "absolute inset-0 h-full w-full object-cover"
                        : "w-full object-cover"}
                      style={metaPlacement === "feed"
                        ? { aspectRatio: getPreviewAspectRatio(activePreviewAspectRatio) }
                        : undefined}
                    />
                  ) : (
                    <div
                      className={metaPlacement !== "feed"
                        ? "absolute inset-0 grid place-items-center bg-slate-800 text-xs text-white/80"
                        : "grid w-full place-items-center bg-slate-100 text-xs text-slate-500"}
                      style={metaPlacement === "feed"
                          ? { aspectRatio: getPreviewAspectRatio(activePreviewAspectRatio) }
                        : undefined}
                    >
                        {activePreviewImageError || "Loading generated image…"}
                    </div>
                  )}
                  {metaPlacement !== "feed" ? (
                    <>
                      <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-transparent to-black/75" />
                      {metaPlacement === "stories" && (
                        <div className="absolute inset-x-3 top-2 flex gap-1">
                          <span className="h-0.5 flex-1 rounded bg-white" />
                          <span className="h-0.5 flex-1 rounded bg-white/50" />
                          <span className="h-0.5 flex-1 rounded bg-white/50" />
                        </div>
                      )}
                      <div className="absolute inset-x-0 top-0 flex items-center gap-2 p-4 text-white">
                        <div className="grid h-8 w-8 place-items-center rounded-full border border-white/80 bg-slate-900/70 text-xs font-bold">{businessName.slice(0, 1).toUpperCase()}</div>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold">{businessName}</p>
                          <p className="text-[10px] text-white/80">Sponsored · {metaPlacement === "reels" ? "Reels" : "Stories"}</p>
                        </div>
                      </div>
                      <div className="absolute inset-x-0 bottom-0 space-y-3 p-4 text-white">
                        <p className="line-clamp-3 text-sm font-medium leading-5">{creative.primaryText}</p>
                        {destinationUrl ? (
                          <a
                            href={destinationUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block rounded-full bg-white px-4 py-2.5 text-center text-xs font-bold text-slate-900"
                          >
                            {ctaLabel(creative.callToAction)}
                          </a>
                        ) : (
                          <span className="block rounded-full bg-white px-4 py-2.5 text-center text-xs font-bold text-slate-900">{ctaLabel(creative.callToAction)}</span>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex items-center gap-2.5 border-b border-slate-100 px-4 py-3">
                        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-900 text-xs font-bold text-white">{businessName.slice(0, 1).toUpperCase()}</div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold text-slate-900">{businessName}</p>
                          <p className="mt-0.5 text-[10px] text-slate-500">Sponsored · {previewFormat}</p>
                        </div>
                        <span aria-hidden="true" className="text-lg leading-none text-slate-500">···</span>
                      </div>
                      <p className="whitespace-pre-wrap px-4 py-3 text-sm leading-5 text-slate-800">{creative.primaryText}</p>
                    </>
                  )}
                </div>
                {metaPlacement === "feed" && (
                  <>
                    <div className="flex items-center justify-between gap-3 bg-slate-50 px-4 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-[10px] uppercase tracking-wide text-slate-500">{displayUrl}</p>
                        <p className="mt-1 line-clamp-2 text-sm font-semibold leading-5 text-slate-900">{creative.headline}</p>
                        <p className="mt-0.5 line-clamp-2 text-xs leading-4 text-slate-600">{creative.description}</p>
                      </div>
                      {destinationUrl ? (
                        <a
                          href={destinationUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="shrink-0 rounded-md bg-slate-200 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-300"
                        >
                          {ctaLabel(creative.callToAction)}
                        </a>
                      ) : (
                        <span className="shrink-0 rounded-md bg-slate-200 px-3 py-2 text-xs font-semibold text-slate-800">{ctaLabel(creative.callToAction)}</span>
                      )}
                    </div>
                    <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 text-[11px] font-semibold text-slate-500">
                      <span>Like</span><span>Comment</span><span>Share</span>
                    </div>
                  </>
                )}
              </div>
            )}
            {activePlatform === "metaAds" && creative.metaPack?.format === "CAROUSEL" && visibleCampaignImageAssets.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-900">Meta carousel · ordered cards</p>
                  <span className="text-[10px] text-slate-500">{visibleCampaignImageAssets.length} cards</span>
                </div>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {visibleCampaignImageAssets
                    .filter((asset) => asset.capabilityId === "meta-carousel")
                    .sort((left, right) => left.assetIndex - right.assetIndex)
                    .map((asset, index) => {
                      const source = campaignImageSources[asset.assetId] ?? "";
                      return (
                        <button
                          key={asset.assetId}
                          type="button"
                          onClick={() => setSelectedCampaignImageAssetId(asset.assetId)}
                          className="w-32 shrink-0 overflow-hidden rounded-lg border border-slate-200 text-left"
                        >
                          {source ? (
                            <Image
                              src={source}
                              alt={`Meta carousel card ${index + 1}`}
                              width={240}
                              height={240}
                              unoptimized
                              className="aspect-square w-full object-cover"
                            />
                          ) : (
                            <span className="grid aspect-square place-items-center bg-slate-100 text-[10px] text-slate-500">
                              {campaignImageErrors[asset.assetId] ? "Unavailable" : "Loading…"}
                            </span>
                          )}
                          <span className="block px-2 py-1.5 text-[10px] font-medium text-slate-700">
                            Card {index + 1}
                          </span>
                        </button>
                      );
                    })}
                </div>
                <p className="mt-2 text-[10px] text-slate-500">
                  Preview only. Confirm per-card copy, destination, and provider format compatibility before creating an ad.
                </p>
              </div>
            )}
            {(activePlatform === "googleAds" ? creative.googlePack : creative.metaPack) && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-bold text-slate-800">Additional copy assets · Same creative</p>
                <div className="mt-2 space-y-2">
                  {activePlatform === "metaAds" && creative.metaPack?.primaryTexts?.slice(0, 4).map((value, index) => (
                    <p key={`primary-${index}`} className="text-xs leading-5 text-slate-700"><span className="mr-1 text-slate-400">Text {index + 1}</span>{value}</p>
                  ))}
                  {activePlatform === "googleAds" && creative.googlePack?.longHeadlines?.slice(0, 3).map((value, index) => (
                    <p key={`long-headline-${index}`} className="text-xs leading-5 text-slate-700"><span className="mr-1 text-slate-400">Long H{index + 1}</span>{value}</p>
                  ))}
                  {(activePlatform === "googleAds" ? creative.googlePack?.headlines : creative.metaPack?.headlines)?.slice(0, 5).map((value, index) => (
                    <p key={`headline-${index}`} className="text-xs text-slate-700"><span className="mr-1 text-slate-400">H{index + 1}</span>{value}</p>
                  ))}
                  {(activePlatform === "googleAds" ? creative.googlePack?.descriptions : creative.metaPack?.descriptions)?.slice(0, 4).map((value, index) => (
                    <p key={`description-${index}`} className="text-xs leading-5 text-slate-600"><span className="mr-1 text-slate-400">D{index + 1}</span>{value}</p>
                  ))}
                </div>
              </div>
            )}
            <p className="text-[10px] leading-4 text-slate-500">Placement mockups only. Actual delivery depends on the placements enabled in the ad set and the platform’s rendering.</p>
          </div>

          <aside className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">Generated campaign copy</h3>
              <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-semibold text-amber-800">Draft</span>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Headline</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">{creative.headline}</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Primary text</p>
              <p className="mt-1 whitespace-pre-wrap text-sm leading-5 text-slate-700">{creative.primaryText}</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Description</p>
              <p className="mt-1 text-sm leading-5 text-slate-700">{creative.description}</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Call to action</p>
              <p className="mt-1 text-sm text-slate-700">{ctaLabel(creative.callToAction)}</p>
            </div>
            <p className="border-t border-slate-200 pt-3 text-[11px] leading-5 text-slate-500">
              This AI-generated content is saved as-is in the campaign draft. It cannot be edited, approved or regenerated from this flow.
            </p>
          </aside>
        </div>
      )}
      </div>
    </section>
  );
}
