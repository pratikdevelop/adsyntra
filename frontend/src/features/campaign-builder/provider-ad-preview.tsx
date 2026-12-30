"use client";

import { useEffect, useState } from "react";
import axios from "axios";
import { resolveMetaPreviewContent, type MetaExistingPagePostPreview } from "./meta-existing-post-mode.js";

type GooglePreviewProps = {
  provider: "googleAds";
  format?: "SEARCH" | "PERFORMANCE_MAX" | "DISPLAY";
  businessName: string;
  finalUrl: string;
  headlines: string[];
  descriptions: string[];
  imageUrls?: string[];
  callToAction?: string;
};

type MetaPreviewProps = {
  provider: "metaAds";
  pageName: string;
  primaryText: string;
  headline: string;
  description: string;
  callToAction: string;
  destinationUrl: string;
  imageUrl?: string;
  existingPost?: MetaExistingPagePostPreview | null;
};

export type ProviderAdPreviewProps = GooglePreviewProps | MetaPreviewProps;

const GOOGLE_PMAX_PLACEMENTS = ["Search", "YouTube", "Display", "Discover", "Gmail", "Maps"] as const;
const META_PLACEMENTS = ["Feed", "Stories", "Reels"] as const;

function displayDomain(value: string): string {
  try {
    return new URL(value).hostname.replace(/^www\./, "");
  } catch {
    return value || "example.com";
  }
}

function ctaLabel(value: string): string {
  return (value || "")
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function GooglePMaxPreview(props: GooglePreviewProps) {
  const [placement, setPlacement] = useState<(typeof GOOGLE_PMAX_PLACEMENTS)[number]>("Search");
  const headlines = props.headlines.filter(Boolean);
  const descriptions = props.descriptions.filter(Boolean);
  const imageUrl = props.imageUrls?.filter(Boolean)[0];
  const headline = headlines[0] || "Performance Max headline";
  const description = descriptions[0] || "Performance Max description";

  return (
    <div className="w-full min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="border-b border-slate-100 p-3">
        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Google Ads · Performance Max placements</p>
        <div className="flex flex-wrap gap-1" aria-label="Performance Max placements">
          {GOOGLE_PMAX_PLACEMENTS.map((item) => (
            <button key={item} type="button" aria-pressed={placement === item} onClick={() => setPlacement(item)}
              className={placement === item ? "rounded-md bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white" : "rounded-md px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"}>
              {item}
            </button>
          ))}
        </div>
      </div>
      {placement === "Search" ? (
        <div className="p-4 sm:p-5">
          <div className="flex items-center gap-2 text-xs text-slate-600"><span className="grid h-7 w-7 place-items-center rounded-full border border-slate-200 text-[10px] font-bold">G</span><span>Sponsored</span></div>
          <p className="mt-2 break-all text-sm text-slate-700">{displayDomain(props.finalUrl)} › {props.businessName || "Business"}</p>
          <p className="mt-1 break-words text-lg leading-7 text-[#1a0dab]">{headlines.slice(0, 3).join(" | ") || headline}</p>
          <p className="mt-1 break-words text-sm leading-6 text-[#4d5156]">{descriptions.slice(0, 2).join(" ") || description}</p>
        </div>
      ) : placement === "Maps" ? (
        <div className="p-4">
          <div className="grid aspect-[16/7] place-items-center bg-[#e8eeea]"><span className="grid h-10 w-10 place-items-center rounded-full bg-blue-600 text-lg text-white shadow-lg">•</span></div>
          <p className="mt-3 font-semibold text-slate-900">{props.businessName || "Business"}</p><p className="mt-1 text-xs text-slate-600">{headline}</p>
        </div>
      ) : placement === "Gmail" ? (
        <div className="p-4">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-bold">{props.businessName?.charAt(0).toUpperCase() || "G"}</span>
            <div className="min-w-0"><p className="text-sm font-semibold text-slate-900">{props.businessName || "Business"} <span className="ml-1 rounded bg-slate-100 px-1 text-[10px]">Ad</span></p><p className="mt-1 text-sm font-semibold">{headline}</p><p className="mt-1 text-xs text-slate-600">{description}</p></div>
          </div>
          {imageUrl && <img src={imageUrl} alt="" className="mt-3 aspect-[16/9] w-full rounded-lg object-cover" />}
        </div>
      ) : (
        <div>
          {imageUrl ? <img src={imageUrl} alt="" className={placement === "YouTube" ? "aspect-video w-full object-cover" : "aspect-[16/10] w-full object-cover"} />
            : <div className={placement === "YouTube" ? "grid aspect-video w-full place-items-center bg-slate-100 text-xs text-slate-500" : "grid aspect-[16/10] w-full place-items-center bg-slate-100 text-xs text-slate-500"}>Creative media</div>}
          <div className="space-y-2 p-4">
            <p className="break-words text-base font-semibold leading-5 text-slate-900">{headline}</p>
            <p className="break-words text-sm leading-5 text-slate-600">{description}</p>
          </div>
        </div>
      )}
      <p className="px-4 pb-4 text-[10px] leading-4 text-slate-500">Conceptual placement preview. Actual provider rendering depends on enabled placements and available assets.</p>
    </div>
  );
}

function GooglePreview(props: GooglePreviewProps) {
  const headlines = props.headlines.filter(Boolean);
  const descriptions = props.descriptions.filter(Boolean);
  const imageUrl = props.imageUrls?.filter(Boolean)[0];
  if (props.format === "PERFORMANCE_MAX") return <GooglePMaxPreview {...props} />;
  if (props.format === "DISPLAY") {
    return (
      <div className="w-full min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {imageUrl ? <img src={imageUrl} alt="" className="aspect-[16/9] w-full object-cover" /> : <div className="grid aspect-[16/9] w-full place-items-center bg-slate-100 text-xs text-slate-500">Creative media</div>}
        <div className="space-y-2 p-4"><p className="break-words text-base font-semibold text-slate-900">{headlines[0] || "Display headline"}</p><p className="break-words text-sm text-slate-600">{descriptions[0] || "Display description"}</p></div>
      </div>
    );
  }
  return (
    <div className="w-full min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex items-center gap-2 text-xs text-slate-600"><span className="grid h-7 w-7 place-items-center rounded-full border border-slate-200 text-[10px] font-bold">G</span><span>Sponsored</span></div>
      <p className="mt-2 break-words text-sm text-slate-700">{displayDomain(props.finalUrl)} › {props.businessName || "Business"}</p>
      <p className="mt-1 break-words text-lg leading-7 text-[#1a0dab] sm:text-xl">{headlines.slice(0, 3).join(" | ") || "Headline"}</p>
      <p className="mt-1 break-words text-sm leading-6 text-[#4d5156]">{descriptions.slice(0, 2).join(" ") || "Description"}</p>
    </div>
  );
}

function MetaPreview(props: MetaPreviewProps) {
  const [placement, setPlacement] = useState<(typeof META_PLACEMENTS)[number]>("Feed");
  const content = resolveMetaPreviewContent(props);
  const activePlacement = content.isExistingPost ? "Feed" : placement;
  const initial = props.pageName.trim().charAt(0).toUpperCase() || "M";
  const createdLabel = content.createdTime
    ? new Date(content.createdTime).toLocaleDateString()
    : "Published Page post";

  return (
    <div className="mx-auto w-full max-w-[540px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#0866ff] text-[11px] font-extrabold text-white">f</span>
          <div>
            <p className="text-xs font-bold text-slate-900">Meta placement preview</p>
            <p className="text-[10px] text-slate-500">{content.isExistingPost ? "Published Page post" : "Editable ad creative"}</p>
          </div>
        </div>
        <span className={content.isExistingPost
          ? "rounded-full bg-blue-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-blue-700"
          : "rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-600"}>
          {content.isExistingPost ? "Original post" : "Draft"}
        </span>
      </div>
      {!content.isExistingPost && (
        <div className="flex flex-wrap gap-1 border-b border-slate-100 px-3 py-2" aria-label="Meta placements">
          {META_PLACEMENTS.map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={placement === item}
              onClick={() => setPlacement(item)}
              className={placement === item
                ? "rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white"
                : "rounded-lg px-3 py-1.5 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-100"}
            >
              {item}
            </button>
          ))}
        </div>
      )}
      <div className="bg-[#f3f4f6] p-3 sm:p-4">
        {activePlacement === "Feed" ? (
          <div className="overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200/70">
            <div className="flex items-center gap-3 px-4 py-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-600 to-indigo-700 text-xs font-bold text-white shadow-sm">
                {initial}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-slate-900">{props.pageName || "Facebook Page"}</p>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  {content.isExistingPost ? createdLabel + " · Published post" : "Sponsored · Feed"}
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-500">•••</span>
            </div>
            {content.primaryText ? (
              <p className="whitespace-pre-wrap break-words px-4 pb-3 text-[13px] leading-5 text-slate-800">{content.primaryText}</p>
            ) : content.isExistingPost ? (
              <p className="px-4 pb-3 text-xs italic text-slate-500">This Page post has no text. Meta will use the published post content.</p>
            ) : null}
            {content.imageUrl ? (
              <img src={content.imageUrl} alt="" className="max-h-[460px] w-full bg-slate-100 object-cover" />
            ) : (
              <div className="grid aspect-[4/3] place-items-center bg-slate-100 px-6 text-center text-xs leading-5 text-slate-500">
                {content.isExistingPost
                  ? "Meta did not return a preview image for this post. The published Page post remains the creative source."
                  : "Choose an image from the Asset Library to complete this preview."}
              </div>
            )}
            {content.isExistingPost ? (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-white px-4 py-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wide text-blue-700">Existing Page post</p>
                  <p className="mt-1 text-xs text-slate-600">Original text and media · supplied by Facebook</p>
                </div>
                {content.permalinkUrl && (
                  <a href={content.permalinkUrl} target="_blank" rel="noreferrer"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50">
                    View original post
                  </a>
                )}
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3 bg-slate-50 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-[10px] uppercase tracking-wide text-slate-500">{displayDomain(content.destinationUrl)}</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">{content.headline || "Ad headline"}</p>
                  {content.description && <p className="mt-0.5 text-xs text-slate-600">{content.description}</p>}
                </div>
                <span className="shrink-0 rounded-lg bg-slate-200 px-3 py-2 text-xs font-semibold text-slate-800">{ctaLabel(content.callToAction)}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="mx-auto w-full max-w-[320px]">
            <div className="relative aspect-[9/16] overflow-hidden rounded-2xl bg-slate-900 shadow-lg">
              {content.imageUrl ? (
                <img src={content.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
              ) : (
                <div className="absolute inset-0 grid place-items-center bg-slate-800 text-xs text-white/70">Creative media</div>
              )}
              <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/75" />
              <div className="absolute inset-x-0 top-0 flex items-center gap-2 p-4 text-white">
                <span className="grid h-8 w-8 place-items-center rounded-full bg-white/20 text-xs font-bold">{initial}</span>
                <span className="text-xs font-semibold">{props.pageName || "Facebook Page"}</span>
              </div>
              <div className="absolute inset-x-0 bottom-0 space-y-3 p-4 text-white">
                <p className="line-clamp-4 whitespace-pre-wrap text-sm leading-5">{content.primaryText || "Your ad text appears here."}</p>
                <span className="block rounded-full bg-white px-4 py-2.5 text-center text-xs font-bold text-slate-900">{ctaLabel(content.callToAction)}</span>
              </div>
            </div>
          </div>
        )}
      </div>
      <p className="px-4 py-3 text-[10px] leading-4 text-slate-500">
        {content.isExistingPost
          ? "This preview uses the text and image returned for the selected Page post. Meta controls the final post CTA, link and placement rendering."
          : "Conceptual preview only. Final rendering depends on Meta's selected placements, account eligibility and available media."}
      </p>
    </div>
  );
}

export function ProviderAdPreview(props: ProviderAdPreviewProps) {
  return props.provider === "googleAds" ? <GooglePreview {...props} /> : <MetaPreview {...props} />;
}

type NativeProviderPreviewProps = {
  provider: "googleAds" | "metaAds";
  backendUrl: string;
  getToken: () => Promise<string | null>;
  resourceId: string;
  metaFormat?: "MOBILE_FEED_STANDARD" | "DESKTOP_FEED_STANDARD" | "INSTAGRAM_STANDARD" | "INSTAGRAM_STORY" | "INSTAGRAM_REELS";
};

export function NativeProviderPreview({
  provider,
  backendUrl,
  getToken,
  resourceId,
  metaFormat = "MOBILE_FEED_STANDARD",
}: NativeProviderPreviewProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [metaHtml, setMetaHtml] = useState("");
  const [googleUrl, setGoogleUrl] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const token = await getToken();
        if (!token) throw new Error("Your session has expired.");
        const path = provider === "metaAds"
          ? `/api/ads/meta/ads/${encodeURIComponent(resourceId)}/preview?adFormat=${encodeURIComponent(metaFormat)}`
          : `/api/ads/google/asset-groups/${encodeURIComponent(resourceId)}/preview`;
        const response = await axios.get(`${backendUrl}${path}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.data?.success) throw new Error(response.data?.message || "Provider preview unavailable.");
        if (cancelled) return;
        if (provider === "metaAds") {
          const preview = (response.data.previews ?? []).find((item: Record<string, unknown>) =>
            typeof item.body === "string" || typeof item.html === "string"
          ) as Record<string, unknown> | undefined;
          setMetaHtml(typeof preview?.body === "string" ? preview.body : typeof preview?.html === "string" ? preview.html : "");
          if (!preview) setError("Meta did not return preview HTML.");
        } else {
          setGoogleUrl(typeof response.data.shareablePreviewUrl === "string" ? response.data.shareablePreviewUrl : "");
          if (!response.data.shareablePreviewUrl) setError("Google did not return a shareable preview URL.");
        }
      } catch (loadError) {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : "Provider preview unavailable.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [backendUrl, getToken, metaFormat, provider, resourceId]);

  if (loading) return <div className="grid min-h-48 place-items-center rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-500">Loading native provider preview…</div>;
  if (error) return <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800">{error}</div>;

  if (provider === "metaAds" && metaHtml) {
    return (
      <iframe
        title="Meta native ad preview"
        srcDoc={metaHtml}
        sandbox=""
        className="h-[620px] w-full rounded-xl border border-slate-200 bg-white"
      />
    );
  }
  if (provider === "googleAds" && googleUrl) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
        <p className="text-xs leading-5 text-slate-600">Google returned a native PMax preview. Google preview pages may block embedding.</p>
        <a href={googleUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700">
          Open Google native preview
        </a>
      </div>
    );
  }
  return null;
}
