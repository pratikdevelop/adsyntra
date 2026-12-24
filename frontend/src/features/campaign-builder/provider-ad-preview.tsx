type GoogleSearchPreviewProps = {
  provider: "googleAds";
  businessName: string;
  finalUrl: string;
  headlines: string[];
  descriptions: string[];
};

type MetaFeedPreviewProps = {
  provider: "metaAds";
  pageName: string;
  primaryText: string;
  headline: string;
  description: string;
  callToAction: string;
  destinationUrl: string;
  imageUrl?: string;
};

type ProviderAdPreviewProps = GoogleSearchPreviewProps | MetaFeedPreviewProps;

function displayDomain(value: string): string {
  try {
    return new URL(value).hostname.replace(/^www\./, "");
  } catch {
    return value || "example.com";
  }
}

function ctaLabel(value: string): string {
  return value
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function ProviderAdPreview(props: ProviderAdPreviewProps) {
  if (props.provider === "googleAds") {
    const headlines = props.headlines.filter(Boolean);
    const descriptions = props.descriptions.filter(Boolean);
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <p className="mb-4 text-xs font-bold uppercase tracking-wide text-slate-500">Google Ads search preview</p>
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <span className="grid h-7 w-7 place-items-center rounded-full border border-slate-200 text-[10px] font-bold">G</span>
          <span>Sponsored</span>
        </div>
        <div className="mt-2 text-sm text-slate-700">{displayDomain(props.finalUrl)} › {props.businessName || "Business"}</div>
        <div className="mt-1 text-xl leading-7 text-[#1a0dab]">
          {headlines.slice(0, 3).join(" | ") || "Headline"}
        </div>
        <p className="mt-1 text-sm leading-6 text-[#4d5156]">
          {descriptions.slice(0, 2).join(" ") || "Description"}
        </p>
        <p className="mt-3 text-[11px] leading-5 text-slate-500">
          Conceptual preview. Google may combine or omit available headline and description assets.
        </p>
      </div>
    );
  }

  const pageInitial = props.pageName.trim().charAt(0).toUpperCase() || "M";
  return (
    <div className="mx-auto max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center gap-2.5 px-4 py-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-900 text-xs font-bold text-white">{pageInitial}</span>
        <div className="min-w-0">
          <p className="truncate text-xs font-bold text-slate-900">{props.pageName || "Facebook Page"}</p>
          <p className="text-[10px] text-slate-500">Sponsored · Feed</p>
        </div>
        <span className="ml-auto text-lg text-slate-500">···</span>
      </div>
      {props.primaryText && (
        <p className="whitespace-pre-wrap px-4 pb-3 text-sm leading-5 text-slate-800">{props.primaryText}</p>
      )}
      {props.imageUrl ? (
        <img src={props.imageUrl} alt="" className="aspect-square w-full object-cover" />
      ) : (
        <div className="grid aspect-square w-full place-items-center bg-slate-100 text-xs text-slate-500">Creative media</div>
      )}
      <div className="flex items-center justify-between gap-3 bg-slate-50 px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-[10px] uppercase tracking-wide text-slate-500">{displayDomain(props.destinationUrl)}</p>
          <p className="mt-1 line-clamp-2 text-sm font-semibold leading-5 text-slate-900">{props.headline || "Ad headline"}</p>
          {props.description && <p className="mt-0.5 line-clamp-2 text-xs leading-4 text-slate-600">{props.description}</p>}
        </div>
        <span className="shrink-0 rounded-md bg-slate-200 px-3 py-2 text-xs font-semibold text-slate-800">
          {ctaLabel(props.callToAction)}
        </span>
      </div>
      <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2.5 text-[11px] font-semibold text-slate-500">
        <span>Like</span><span>Comment</span><span>Share</span>
      </div>
    </div>
  );
}
