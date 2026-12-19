"use client";

import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useRef, useState } from "react";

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
  success?: boolean;
  message?: string;
  draft?: unknown;
  creative?: AiCampaignCreativeDraft;
}

interface CreativeForm {
  headline: string;
  primaryText: string;
  description: string;
  callToAction: string;
}

const CTA_OPTIONS = [
  { value: "SHOP_NOW", label: "Shop Now" },
  { value: "LEARN_MORE", label: "Learn More" },
  { value: "SIGN_UP", label: "Sign Up" },
  { value: "CONTACT_US", label: "Contact Us" },
  { value: "DOWNLOAD", label: "Download" },
];

function ctaLabel(value: string): string {
  return CTA_OPTIONS.find((item) => item.value === value)?.label ??
    value.replaceAll("_", " ").toLowerCase().replace(/^./, (character) => character.toUpperCase());
}

function creativeForm(creative?: AiCampaignCreativeDraft): CreativeForm {
  return {
    headline: creative?.headline ?? "",
    primaryText: creative?.primaryText ?? "",
    description: creative?.description ?? "",
    callToAction: CTA_OPTIONS.some((item) => item.value === creative?.callToAction)
      ? creative!.callToAction
      : "LEARN_MORE",
  };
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
  const [form, setForm] = useState<CreativeForm>(() => creativeForm(initialCreative));
  const [generating, setGenerating] = useState(initialGeneration?.status === "GENERATING");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [imageSrc, setImageSrc] = useState("");
  const [imageError, setImageError] = useState("");
  const [previewPlatform, setPreviewPlatform] = useState<AiCampaignCreativePlatform>(
    initialCreative?.previewPlatform ?? initialCreative?.platforms[0] ?? "metaAds",
  );
  const initialRequestStarted = useRef(false);

  const requestCreative = useCallback(async (regenerate: boolean) => {
    try {
      setGenerating(true);
      setError("");
      const token = await getToken();
      if (!token) throw new Error("Please sign in to generate your ad creative.");

      const response = await fetch(
        `${API_BASE_URL}/api/onboarding/runs/${encodeURIComponent(runId)}/ai-creative`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify(regenerate ? { regenerate: true } : {}),
          cache: "no-store",
        },
      );
      const payload = await response.json().catch(() => ({})) as ApiResponse;
      if (!response.ok || !payload.draft || !payload.creative) {
        throw new Error(payload.message || `AI creative generation failed (HTTP ${response.status}).`);
      }

      setCreative(payload.creative);
      setForm(creativeForm(payload.creative));
      setPreviewPlatform(payload.creative.previewPlatform ?? payload.creative.platforms[0] ?? "metaAds");
      onDraftUpdated(payload.draft);
    } catch (requestError) {
      // Keep the previously generated creative on screen if generation fails.
      setError(requestError instanceof Error ? requestError.message : "Unable to generate the ad creative right now.");
    } finally {
      setGenerating(false);
    }
  }, [getToken, onDraftUpdated, runId]);

  useEffect(() => {
    if (initialRequestStarted.current || initialCreative) return;
    initialRequestStarted.current = true;
    void Promise.resolve().then(() => requestCreative(false));
  }, [initialCreative, requestCreative]);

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
      } catch (imageLoadError) {
        if (!controller.signal.aborted) {
          setImageError(imageLoadError instanceof Error ? imageLoadError.message : "Unable to display the saved image.");
        }
      }
    };
    void loadImage();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [creative?.imageAssetId, creative?.imageContentUrl, getToken]);

  const saveCreative = async (status: "DRAFT" | "APPROVED") => {
    if (!creative) return;
    try {
      setSaving(true);
      setError("");
      const token = await getToken();
      if (!token) throw new Error("Please sign in to save your ad creative.");
      const response = await fetch(
        `${API_BASE_URL}/api/onboarding/runs/${encodeURIComponent(runId)}/ai-creative`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ ...form, status }),
        },
      );
      const payload = await response.json().catch(() => ({})) as ApiResponse;
      if (!response.ok || !payload.draft || !payload.creative) {
        throw new Error(payload.message || `Could not save this creative (HTTP ${response.status}).`);
      }
      setCreative(payload.creative);
      setForm(creativeForm(payload.creative));
      onDraftUpdated(payload.draft);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save the creative.");
    } finally {
      setSaving(false);
    }
  };

  const selectedPlatforms = creative?.platforms ?? [];
  const activePlatform = selectedPlatforms.includes(previewPlatform)
    ? previewPlatform
    : selectedPlatforms[0] ?? "metaAds";
  const isGoogleSearch = activePlatform === "googleAds" && creative?.campaignType === "SEARCH";
  const previewFormat = activePlatform === "metaAds"
    ? creative?.campaignObjective?.replaceAll("_", " ") || "Single image"
    : creative?.campaignType.replaceAll("_", " ") || "Campaign";

  return (
    <section className="mb-7 rounded-2xl border border-blue-200 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-blue-700">AI Creative Studio · One creative</p>
          <h2 className="mt-1 text-xl font-bold text-slate-950">Create your ad creative with AI</h2>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-slate-500">
            Generate one image with matching ad copy for {businessName}. Edit it, preview the selected platform format, then approve it.
          </p>
        </div>
        {creative && (
          <span className={creative.status === "APPROVED" ? "rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700" : "rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800"}>
            {creative.status === "APPROVED" ? "Approved by you" : "Needs your review"}
          </span>
        )}
      </div>

      {generating && (
        <div className="mt-4 flex items-center gap-3 rounded-xl bg-blue-50 p-3 text-sm text-blue-900">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-200 border-t-blue-700" />
          {creative ? "Generating a replacement. Your current creative is preserved until it succeeds…" : "Generating one image and its matching ad copy…"}
        </div>
      )}
      {error && (
        <div role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs leading-5 text-rose-800">
          {error}
          {creative ? " Your existing creative has not been changed." : ""}
        </div>
      )}

      {!creative && !generating && (
        <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
          <p className="text-sm font-semibold text-slate-800">Your single AI creative is not ready yet.</p>
          <p className="mt-1 text-xs text-slate-500">Generate one image, headline, primary text, description and CTA.</p>
          <button type="button" onClick={() => void requestCreative(false)} className="mt-4 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">
            Generate creative
          </button>
        </div>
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

            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
                <div>
                  <p className="text-xs font-bold text-slate-900">{businessName}</p>
                  <p className="text-[10px] text-slate-500">{isGoogleSearch ? "Sponsored · Google Search" : activePlatform === "metaAds" ? `Sponsored · Facebook / Instagram · ${previewFormat}` : `Sponsored · Google ${previewFormat}`}</p>
                </div>
                <span className="text-[10px] font-medium text-slate-400">Ad preview</span>
              </div>

              {isGoogleSearch ? (
                <div className="space-y-2 border-b border-slate-100 p-4">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Search result · Sponsored</p>
                  <p className="text-sm font-semibold leading-5 text-blue-700">{form.headline}</p>
                  <p className="text-xs leading-5 text-slate-700">{form.description}</p>
                  <p className="text-xs leading-5 text-slate-600">{form.primaryText}</p>
                  <span className="inline-flex rounded-md bg-slate-100 px-2.5 py-1.5 text-[10px] font-semibold text-slate-700">{ctaLabel(form.callToAction)}</span>
                </div>
              ) : imageSrc ? (
                <img src={imageSrc} alt="Generated campaign creative" className="aspect-[4/3] w-full object-cover" />
              ) : (
                <div className="flex aspect-[4/3] items-center justify-center bg-slate-100 text-xs text-slate-500">
                  {imageError || "Loading your generated image…"}
                </div>
              )}

              {isGoogleSearch && imageSrc && (
                <div className="border-t border-slate-100 p-3">
                  <img src={imageSrc} alt="Generated campaign image asset" className="max-h-52 w-full rounded-lg object-contain bg-slate-50" />
                  <p className="mt-2 text-[10px] leading-4 text-slate-500">
                    Generated image asset saved with this creative. Google Search text ads do not display this image in the search-result preview.
                  </p>
                </div>
              )}

              {!isGoogleSearch && (
                <div className="space-y-2 p-3">
                  <p className="text-xs leading-5 text-slate-700">{form.primaryText}</p>
                  <p className="text-base font-bold leading-6 text-slate-950">{form.headline}</p>
                  <p className="text-xs leading-5 text-slate-600">{form.description}</p>
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate text-[10px] text-slate-500">{creative.imageAspectRatio} · {previewFormat}</span>
                    <span className="shrink-0 rounded-md bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-800">{ctaLabel(form.callToAction)}</span>
                  </div>
                </div>
              )}
            </div>
            {(activePlatform === "googleAds" ? creative.googlePack : creative.metaPack) && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-bold text-slate-800">Additional copy assets · Same creative</p>
                <p className="mt-1 text-[10px] leading-4 text-slate-500">
                  These are text assets within this one ad creative, not separate creative variations.
                </p>
                <div className="mt-2 space-y-2">
                  {activePlatform === "metaAds" && creative.metaPack?.primaryTexts?.slice(0, 4).map((value, index) => (
                    <p key={`primary-${index}`} className="text-xs leading-5 text-slate-700">
                      <span className="mr-1 text-slate-400">Text {index + 1}</span>{value}
                    </p>
                  ))}
                  {activePlatform === "googleAds" && creative.googlePack?.longHeadlines?.slice(0, 3).map((value, index) => (
                    <p key={`long-headline-${index}`} className="text-xs leading-5 text-slate-700">
                      <span className="mr-1 text-slate-400">Long H{index + 1}</span>{value}
                    </p>
                  ))}
                  {(activePlatform === "googleAds"
                    ? creative.googlePack?.headlines
                    : creative.metaPack?.headlines)?.slice(0, 5).map((value, index) => (
                    <p key={`headline-${index}`} className="text-xs text-slate-700">
                      <span className="mr-1 text-slate-400">H{index + 1}</span>{value}
                    </p>
                  ))}
                  {(activePlatform === "googleAds"
                    ? creative.googlePack?.descriptions
                    : creative.metaPack?.descriptions)?.slice(0, 4).map((value, index) => (
                    <p key={`description-${index}`} className="text-xs leading-5 text-slate-600">
                      <span className="mr-1 text-slate-400">D{index + 1}</span>{value}
                    </p>
                  ))}
                </div>
              </div>
            )}
            <p className="text-[10px] leading-4 text-slate-500">
              Preview approximation for review only. Final rendering, placements and asset eligibility are determined by the advertising platform.
            </p>
          </div>

          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              void saveCreative("DRAFT");
            }}
          >
            <h3 className="text-sm font-bold text-slate-900">Edit your creative</h3>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-slate-700">Headline</span>
              <input
                value={form.headline}
                maxLength={100}
                onChange={(event) => setForm((current) => ({ ...current, headline: event.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-slate-700">Primary text</span>
              <textarea
                value={form.primaryText}
                rows={4}
                maxLength={1_000}
                onChange={(event) => setForm((current) => ({ ...current, primaryText: event.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-slate-700">Description</span>
              <textarea
                value={form.description}
                rows={2}
                maxLength={300}
                onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-slate-700">Call to action</span>
              <select
                value={form.callToAction}
                onChange={(event) => setForm((current) => ({ ...current, callToAction: event.target.value }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                {CTA_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>
            <div className="flex flex-wrap gap-2 pt-1">
              <button type="submit" disabled={saving || generating} className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                {saving ? "Saving…" : "Save edits"}
              </button>
              <button type="button" onClick={() => void saveCreative("APPROVED")} disabled={saving || generating || creative.status === "APPROVED"} className="rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                {saving ? "Saving…" : creative.status === "APPROVED" ? "Approved" : "Approve creative"}
              </button>
              <button type="button" onClick={() => void requestCreative(true)} disabled={generating || saving} className="rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
                {generating ? "Generating…" : "Regenerate"}
              </button>
            </div>
            <p className="text-[10px] leading-4 text-slate-500">
              Regenerate replaces this one creative only after the new image and copy are successfully saved. Your current version stays available if generation fails.
            </p>
          </form>
        </div>
      )}
    </section>
  );
}
