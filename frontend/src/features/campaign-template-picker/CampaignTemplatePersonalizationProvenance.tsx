"use client";

import type { CampaignTemplatePersonalizationData } from "./campaign-template-picker.types";
import { STATUS_LABELS, readPersonalizationProvenanceRows } from "./campaign-template-personalization-provenance";

/** Shows the advertiser where each AI-assisted campaign detail came from. */
export default function CampaignTemplatePersonalizationProvenance({
  personalization,
}: {
  personalization: CampaignTemplatePersonalizationData | null | undefined;
}) {
  const rows = readPersonalizationProvenanceRows(personalization);
  if (rows.length === 0) return null;

  return (
    <section
      aria-label="Where your campaign details came from"
      className="mt-4 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950 sm:p-5"
    >
      <h3 className="text-sm font-semibold text-slate-950 dark:text-white">Where these details came from</h3>
      <ul className="space-y-2">
        {rows.map((row) => (
          <li key={row.field} className="flex flex-wrap items-start gap-x-3 gap-y-1 text-sm text-slate-700 dark:text-slate-200">
            <span className="min-w-[9rem] font-medium">{row.label}</span>
            <span className="flex-1">{row.value}</span>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_LABELS[row.status].className}`}>
              {STATUS_LABELS[row.status].label}
            </span>
            {row.sourceTitles.length > 0 && (
              <span className="basis-full text-xs text-slate-500 dark:text-slate-400">Source: {row.sourceTitles.join(", ")}</span>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Review every detail before launch. Nothing here is submitted to an advertising platform until you confirm it.
      </p>
    </section>
  );
}
