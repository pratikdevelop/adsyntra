import Link from "next/link";

interface AiProcessingDisclosureProps {
  compact?: boolean;
}

export default function AiProcessingDisclosure({
  compact = false,
}: AiProcessingDisclosureProps) {
  return (
    <div
      role="note"
      aria-label="AI processing and data-use notice"
      className={compact
        ? "rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
        : "rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-5 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"}
    >
      AI-assisted suggestions and generated creatives use the business, campaign, website-evidence, creative-brief or aggregated performance context needed for this feature. The configured text or image provider processes that input to generate a result. Do not paste passwords, access tokens, API keys or raw customer/contact lists into AI prompts. Review every suggestion and generated asset before use; generating it does not publish or change an ad.{" "}
      <Link
        href="/privacy-policy"
        className="font-semibold text-blue-700 underline underline-offset-2 hover:text-blue-800 dark:text-blue-300 dark:hover:text-blue-200"
      >
        Privacy policy
      </Link>
      .
    </div>
  );
}
