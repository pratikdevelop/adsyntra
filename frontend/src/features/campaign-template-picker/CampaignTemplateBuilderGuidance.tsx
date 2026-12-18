"use client";

import type { CampaignTemplateMarketingPlaybook } from "./campaign-template-picker.types";

interface CampaignTemplateBuilderGuidanceProps {
  playbook: CampaignTemplateMarketingPlaybook;
}

const panelClass = "rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900";
const bodyClass = "text-sm text-slate-700 dark:text-slate-200";

export default function CampaignTemplateBuilderGuidance({ playbook }: CampaignTemplateBuilderGuidanceProps) {
  const google = playbook.providerPlans.googleAds;
  const meta = playbook.providerPlans.metaAds;
  const hasOptionalGuidance = Boolean(
    playbook.audienceSegments.length ||
    playbook.strategy.messageAngles.length ||
    google?.adGroups?.some(group => group.keywordThemes.length || (group.negativeKeywordThemes?.length ?? 0)) ||
    google?.assetGroup?.searchThemeSuggestions.length ||
    playbook.measurement.primaryOutcome
  );

  return (
    <section
      aria-label="Selected campaign strategy"
      className="mt-6 space-y-4 rounded-2xl border border-blue-200 bg-white p-4 dark:border-blue-900 dark:bg-slate-950 sm:p-6"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-900 dark:bg-blue-950 dark:text-blue-100">
          {playbook.useCaseLabel}
        </span>
        <span className="rounded-full border border-slate-300 px-3 py-1 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300">
          {playbook.strategy.funnelStage.toLowerCase()} stage
        </span>
        {google && (
          <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">
            Google Ads · {google.availability.toLowerCase().replace(/_/g, " ")}
          </span>
        )}
        {meta && (
          <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
            Meta Ads · {meta.availability.toLowerCase().replace(/_/g, " ")}
          </span>
        )}
      </div>

      <div className="space-y-1.5">
        <h3 className="text-base font-semibold text-slate-950 dark:text-white">
          {playbook.strategy.businessProblem}
        </h3>
        <p className={bodyClass}>{playbook.strategy.whyThisFits}</p>
        <p className={bodyClass}>
          <strong>Campaign goal:</strong> {playbook.strategy.primaryAction}
        </p>
      </div>

      {meta && (meta.availability !== "SUPPORTED" || meta.limitation) && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
          <strong>Meta Ads limitation:</strong> {meta.limitation ?? meta.rationale}
        </div>
      )}

      {hasOptionalGuidance && (
        <details className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900">
          <summary className="cursor-pointer select-none text-sm font-semibold text-slate-800 dark:text-slate-100">
            Optional strategy ideas
          </summary>
          <div className="mt-3 space-y-4">
            {playbook.audienceSegments.length > 0 && (
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Audience ideas</h4>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Ideas for review only. These are not applied as provider targeting.
                </p>
                {playbook.audienceSegments.slice(0, 3).map(segment => (
                  <div key={segment.id} className="mt-2">
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{segment.label}</p>
                    <p className={bodyClass}>{segment.intent}</p>
                  </div>
                ))}
              </div>
            )}

            {playbook.strategy.messageAngles.length > 0 && (
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Message ideas</h4>
                {playbook.strategy.messageAngles.slice(0, 3).map(angle => (
                  <div key={angle.id} className="mt-2">
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{angle.label}</p>
                    <p className={bodyClass}>{angle.angle}</p>
                    {angle.proofRequired.length > 0 && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Confirm before use: {angle.proofRequired.join(" · ")}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {google?.adGroups?.some(group => group.keywordThemes.length || (group.negativeKeywordThemes?.length ?? 0)) && (
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Google Search keyword ideas</h4>
                {google.adGroups.map(group => (
                  <div key={group.id} className="mt-2">
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{group.name}</p>
                    {group.keywordThemes.length > 0 && (
                      <p className={bodyClass}>Suggested themes: {group.keywordThemes.join(" · ")}</p>
                    )}
                    {group.negativeKeywordThemes?.length ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Possible exclusions to review: {group.negativeKeywordThemes.join(" · ")}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            )}

            {google?.assetGroup?.searchThemeSuggestions.length ? (
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Performance Max search themes</h4>
                <p className={bodyClass}>{google.assetGroup.searchThemeSuggestions.join(" · ")}</p>
              </div>
            ) : null}

            {playbook.measurement.primaryOutcome && (
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">What to measure</h4>
                <p className={bodyClass}>{playbook.measurement.primaryOutcome}</p>
              </div>
            )}
          </div>
        </details>
      )}

      <p className="text-xs text-slate-500 dark:text-slate-400">
        Campaign settings, required details, tracking and launch checks are handled in the setup form. Nothing is launched from this guidance panel.
      </p>
    </section>
  );
}
