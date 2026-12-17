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
  return (
    <section aria-label="Selected campaign playbook guidance" className="mt-6 space-y-4 rounded-2xl border border-blue-200 bg-white p-4 dark:border-blue-900 dark:bg-slate-950 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-900 dark:bg-blue-950 dark:text-blue-100">{playbook.useCaseLabel}</span>
        <span className="rounded-full border border-slate-300 px-3 py-1 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300">{playbook.strategy.funnelStage.toLowerCase()} stage</span>
        {playbook.version && <span className="rounded-full border border-slate-300 px-3 py-1 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300">Playbook v{playbook.version}</span>}
        <span className="text-xs text-slate-500 dark:text-slate-400">Strategy and setup guidance</span>
      </div>
      <div className="space-y-1">
        <h3 className="text-base font-semibold text-slate-950 dark:text-white">{playbook.strategy.businessProblem}</h3>
        <p className={bodyClass}>{playbook.strategy.whyThisFits}</p>
        <p className={bodyClass}><strong>Primary action:</strong> {playbook.strategy.primaryAction}</p>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className={panelClass}>
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Audience hypotheses — review, not active targeting</h4>
          {playbook.audienceSegments.map(segment => (
            <div key={segment.id} className="mt-3 space-y-1">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{segment.label}</p>
              <p className={bodyClass}>{segment.intent}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{segment.rationale}</p>
              {segment.exclusionsToConsider.length > 0 && <p className="text-xs text-slate-500 dark:text-slate-400">Exclusions to consider: {segment.exclusionsToConsider.join(" · ")}</p>}
            </div>
          ))}
        </div>
        <div className={panelClass}>
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Message angles and proof to confirm</h4>
          {playbook.strategy.messageAngles.map(angle => (
            <div key={angle.id} className="mt-3 space-y-1">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{angle.label}</p>
              <p className={bodyClass}>{angle.angle}</p>
              {angle.proofRequired.length > 0 && <p className="text-xs text-slate-500 dark:text-slate-400">Evidence to confirm: {angle.proofRequired.join(" · ")}</p>}
            </div>
          ))}
        </div>
      </div>
      {google && (
        <div className={panelClass}>
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Google Ads</h4>
            <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">{google.availability}</span>
            <span className="rounded-full border border-slate-300 px-2 py-1 text-xs dark:border-slate-700">{google.campaignType.replace(/_/g, " ")}</span>
            <span className="rounded-full border border-slate-300 px-2 py-1 text-xs dark:border-slate-700">{google.performanceGoal.replace(/_/g, " ")}</span>
          </div>
          <p className={bodyClass + " mt-2"}>Destination intent: {google.destinationIntent}</p>
          {google.adGroups?.map(group => (
            <div key={group.id} className="mt-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">{group.name}</p>
              <p className={bodyClass}>{group.purpose} {group.rationale}</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Suggested keyword themes only: {group.keywordThemes.join(" · ")}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Negative keyword themes: {group.negativeKeywordThemes?.length ? group.negativeKeywordThemes.join(" · ") : "None pre-filled."}</p>
              {group.negativeKeywordRationale && <p className="text-xs text-slate-500 dark:text-slate-400">{group.negativeKeywordRationale}</p>}
            </div>
          ))}
          {google.assetGroup && (
            <div className="mt-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">{google.assetGroup.name}</p>
              <p className={bodyClass}>{google.assetGroup.purpose} {google.assetGroup.rationale}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Suggested search themes only: {google.assetGroup.searchThemeSuggestions.join(" · ")}</p>
            </div>
          )}
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">Prerequisites: {google.prerequisites.join(" · ")}</p>
        </div>
      )}
      {meta && <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
        <strong>Meta {meta.availability.toLowerCase().replace(/_/g, " ")}:</strong> {meta.limitation ?? meta.rationale}
        {meta.prerequisites.length > 0 && <p className="mt-2 text-xs">Prerequisites: {meta.prerequisites.join(" · ")}</p>}
      </div>}
      {playbook.placeholderInputs && playbook.placeholderInputs.length > 0 && (
        <div className={panelClass}>
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Copy placeholder inputs</h4>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Every bracket token is linked to an advertiser/profile field. Missing values stay editable; supply the value or edit/remove related copy before launch.</p>
          <ul className="mt-3 space-y-2">
            {playbook.placeholderInputs.map(mapping => {
              const requirement = playbook.setupRequirements.find(item => item.id === mapping.setupRequirementId);
              return <li key={mapping.token} className="flex flex-wrap items-center gap-2 text-sm">
                <code className="rounded bg-slate-200 px-2 py-1 text-slate-800 dark:bg-slate-800 dark:text-slate-100">[{mapping.token}]</code>
                <span className="text-slate-500 dark:text-slate-400">→</span>
                <span className="font-medium text-slate-900 dark:text-white">{mapping.inputLabel}</span>
                {requirement && <span className="text-xs text-slate-500 dark:text-slate-400">({requirement.label})</span>}
              </li>;
            })}
          </ul>
        </div>
      )}
      <div className={panelClass}>
        <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Setup requirements</h4>
        <ul className="mt-2 space-y-2">
          {playbook.setupRequirements.map(requirement => <li key={requirement.id} className="text-sm">
            <span className="font-semibold text-slate-900 dark:text-white">{requirement.label}</span>
            <span className="ml-2 rounded-full border border-slate-300 px-2 py-0.5 text-xs dark:border-slate-700">{requirement.requiredBeforeLaunch ? "Required before launch" : "Optional / confirm when relevant"}</span>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{requirement.whyNeeded}</p>
          </li>)}
        </ul>
      </div>
      <div className={panelClass}>
        <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Measurement</h4>
        <p className={bodyClass + " mt-1"}>{playbook.measurement.primaryOutcome}</p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Supporting metrics: {playbook.measurement.supportingMetrics.join(" · ")}</p>
        <p className="text-xs text-slate-500 dark:text-slate-400">Tracking to verify: {playbook.measurement.trackingRequirements.join(" · ")}</p>
      </div>
      <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-100">
        <p><strong>Prefilled:</strong> objective, supported provider campaign type, purposeful hierarchy, editable copy and creative requirements.</p>
        <p className="mt-2"><strong>Still unset or requiring confirmation:</strong> budget, bids, schedule, account/resource IDs, conversion tracking, final destination, active locations/audiences and selected media. Recommendations are not provider settings. Nothing is launched by this panel.</p>
      </div>
    </section>
  );
}
