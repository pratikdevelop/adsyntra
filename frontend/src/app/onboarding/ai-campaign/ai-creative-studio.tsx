"use client";

import { useAuth } from "@clerk/nextjs";
import { useEffect, useRef, useState } from "react";

import type {
  AiCampaignCreativeDraft,
  AiCampaignCreativeGeneration,
  AiCampaignCreativePlatform,
} from "./ai-creative-studio.types";

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000").replace(/\/+$/, "");

interface Props {
  runId: string;
  businessName: string;
  initialCreative?: AiCampaignCreativeDraft;
  initialGeneration?: AiCampaignCreativeGeneration;
  onDraftUpdated: (draft: unknown) => void;
}

interface ApiResponse {
  message?: string;
  draft?: unknown;
  creative?: AiCampaignCreativeDraft;
}

function ctaLabel(value: string): string {
  return value.replaceAll("_", " ").toLowerCase().replace(/^./, (character) => character.toUpperCase());
}

export default function AiCreativeStudio({
  runId,
  businessName,
  initialCreative,
  initialGeneration,
  onDraftUpdated,
}: Props) {
  const { getToken } = useAuth();
  const [creative, setCreative] = useState<AiCampaignCreativeDraft | undefined>(initialCreative);
  const [generating, setGenerating] = useState(!initialCreative && initialGeneration?.status === "GENERATING");
  const [error, setError] = useState("");
  const [imageSrc, setImageSrc] = useState("");
  const [imageError, setImageError] = useState("");
  const [previewPlatform, setPreviewPlatform] = useState<AiCampaignCreativePlatform>(
    initialCreative?.previewPlatform ?? initialCreative?.platforms[0] ?? "metaAds",
  );
  const initialRequestStarted = useRef(false);

  useEffect(() => {
    if (initialRequestStarted.current || initialCreative || initialGeneration?.status === "FAILED") return;
    initialRequestStarted.current = true;
    let cancelled = false;
    const generateOnce = async () => {
      try {
        setGenerating(true);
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
          throw new Error(payload.message || `AI creative generation failed (HTTP ${response.status}).`);
        }
        if (cancelled) return;
        setCreative(payload.creative);
        setPreviewPlatform(payload.creative.previewPlatform ?? payload.creative.platforms[0] ?? "metaAds");
        onDraftUpdated(payload.draft);
      } catch (generationError) {
        if (!cancelled) {
          setError(generationError instanceof Error ? generationError.message : "Unable to create the AI campaign draft.");
        }
      } finally {
        if (!cancelled) setGenerating(false);
      }
    };
    void generateOnce();
    return () => { cancelled = true; };
  }, [getToken, initialCreative, initialGeneration?.status, onDraftUpdated, runId]);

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

  const selectedPlatforms = creative?.platforms ?? [];
  const activePlatform = selectedPlatforms.includes(previewPlatform)
    ? previewPlatform
    : selectedPlatforms[0] ?? "metaAds";
  const isGoogleSearch = activePlatform === "googleAds" && creative?.campaignType === "SEARCH";
  const previewFormat = activePlatform === "metaAds"
    ? creative?.campaignObjective?.replaceAll("_", " ") || "Single image"
    : creative?.campaignType.replaceAll("_", " ") || "Campaign";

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
          <p className="mt-1">No campaign was published. This one-time generation will not be restarted from this flow.</p>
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

      {creative && (
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">Ad preview</h3>
              <div className="flex flex-wrap gap-1.5">
                {selectedPlatforms.map((platform) => (
                  <button
                    key={platform}
                    type="button"
                    onClick={() => setPreviewPlatform(platform)}
                    className={activePlatform === platform ? "rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white" : "rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600"}
                  >
                    {platform === "metaAds" ? "Meta Ads" : "Google Ads"}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_12px_34px_-22px_rgba(30,41,59,.28)]">
              <div className="flex items-center gap-2.5 border-b border-slate-100 px-4 py-3">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-900 text-xs font-bold text-white">
                  {businessName.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-slate-900">{businessName}</p>
                  <p className="mt-0.5 text-[10px] text-slate-500">
                  {isGoogleSearch ? "Sponsored · Google Search" : activePlatform === "metaAds" ? `Sponsored · Facebook / Instagram · ${previewFormat}` : `Sponsored · Google ${previewFormat}`}
                  </p>
                </div>
              </div>
              {isGoogleSearch ? (
                <div className="space-y-2 border-b border-slate-100 p-4">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Search result · Sponsored</p>
                  <p className="text-sm font-semibold leading-5 text-blue-700">{creative.headline}</p>
                  <p className="text-xs leading-5 text-slate-700">{creative.description}</p>
                  <p className="text-xs leading-5 text-slate-600">{creative.primaryText}</p>
                  <span className="inline-flex rounded-md bg-slate-100 px-2.5 py-1.5 text-[10px] font-semibold text-slate-700">{ctaLabel(creative.callToAction)}</span>
                </div>
              ) : imageSrc ? (
                <img src={imageSrc} alt="AI-generated campaign creative" className="aspect-[4/3] w-full object-cover" />
              ) : (
                <div className="flex aspect-[4/3] items-center justify-center bg-slate-100 text-xs text-slate-500">
                  {imageError || "Loading generated image…"}
                </div>
              )}
              {isGoogleSearch && imageSrc && (
                <div className="border-t border-slate-100 p-3">
                  <img src={imageSrc} alt="AI-generated campaign image asset" className="max-h-52 w-full rounded-lg bg-slate-50 object-contain" />
                  <p className="mt-2 text-[10px] leading-4 text-slate-500">Saved image asset. Google Search text ads do not display this image in the search-result preview.</p>
                </div>
              )}
              {!isGoogleSearch && (
                <div className="space-y-2 p-3">
                  <p className="text-xs leading-5 text-slate-700">{creative.primaryText}</p>
                  <p className="text-base font-bold leading-6 text-slate-950">{creative.headline}</p>
                  <p className="text-xs leading-5 text-slate-600">{creative.description}</p>
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate text-[10px] text-slate-500">{creative.imageAspectRatio} · {previewFormat}</span>
                    <span className="shrink-0 rounded-md bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-800">{ctaLabel(creative.callToAction)}</span>
                  </div>
                </div>
              )}
            </div>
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
            <p className="text-[10px] leading-4 text-slate-500">Preview approximation. Final rendering, placements and asset eligibility are determined by the advertising platform.</p>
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
