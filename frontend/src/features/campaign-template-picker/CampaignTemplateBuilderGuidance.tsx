"use client";

import {
  CAMPAIGN_TEMPLATE_INDUSTRY_LABELS,
  type CampaignTemplateIndustry,
  type CampaignTemplateMarketingPlaybook,
} from "./campaign-template-picker.types";
import { assessTemplateBusinessFit, type TemplateFitProfileInput } from "./campaign-template-fit";

const VALID_INDUSTRIES = new Set<CampaignTemplateIndustry>(
  Object.keys(CAMPAIGN_TEMPLATE_INDUSTRY_LABELS) as CampaignTemplateIndustry[],
);

interface CampaignTemplateBuilderGuidanceProps {
  playbook: CampaignTemplateMarketingPlaybook;
  businessProfile?: TemplateFitProfileInput | null;
  selectedObjective?: string | null;
  templateName?: string;
  templateIndustry?: string | null;
}

const panelClass = "rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-900";
const bodyClass = "text-sm text-slate-700 dark:text-slate-200";

export default function CampaignTemplateBuilderGuidance({
  playbook,
  businessProfile,
  selectedObjective,
  templateName,
  templateIndustry,
}: CampaignTemplateBuilderGuidanceProps) {
  const google = playbook.providerPlans.googleAds;
  const meta = playbook.providerPlans.metaAds;
  const normalizedIndustry: CampaignTemplateIndustry =
    templateIndustry && VALID_INDUSTRIES.has(templateIndustry as CampaignTemplateIndustry)
      ? (templateIndustry as CampaignTemplateIndustry)
      : "GENERAL";
  const fitAssessment = assessTemplateBusinessFit({
    template: {
      id: playbook.useCaseId,
      name: templateName || playbook.useCaseLabel,
      industry: normalizedIndustry,
      objective: playbook.supportedObjectives?.[0] ?? "LEADS",
      providers: [
        ...(google ? ["googleAds" as const] : []),
        ...(meta?.availability === "SUPPORTED" ? ["metaAds" as const] : []),
      ],
      googleCampaignType: google?.campaignType ?? "SEARCH",
      marketingPlaybook: playbook,
    },
    profile: businessProfile,
    selectedObjective,
  });
  const hasOptionalGuidance = Boolean(
    playbook.audienceSegments.length ||
    playbook.strategy.messageAngles.length ||
    playbook.businessFit.notSuitableFor.length ||
    playbook.strategy.whenNotToUse.length ||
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

      {fitAssessment.domainMismatch && (
        <div
          role="status"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100"
        >
          <p className="font-semibold">{fitAssessment.domainMismatch.title}</p>
          <p className="mt-1">{fitAssessment.domainMismatch.summary}</p>
          {fitAssessment.domainMismatch.cautions.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
              {fitAssessment.domainMismatch.cautions.slice(0, 4).map((caution) => (
                <li key={caution}>{caution}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {fitAssessment.objectiveConflict && (
        <div
          role="status"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100"
        >
          <strong>Objective mismatch:</strong> {fitAssessment.objectiveConflict.message}
        </div>
      )}

      {meta && (meta.availability !== "SUPPORTED" || meta.limitation) && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
          <strong>Meta Ads limitation:</strong> {meta.limitation ?? meta.rationale}
        </div>
      )}

      {playbook.mustCustomize?.length ? (
        <div className={panelClass}>
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
            Customize before launch
          </h4>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700 dark:text-slate-200">
            {playbook.mustCustomize.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {hasOptionalGuidance && (
        <details className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900">
          <summary className="cursor-pointer select-none text-sm font-semibold text-slate-800 dark:text-slate-100">
            Optional strategy, extensions &amp; budget guidance
          </summary>
          <div className="mt-3 space-y-4">
            {playbook.budgetAndBiddingStarter && (
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Bidding &amp; budget starter</h4>
                <p className={bodyClass}>
                  <strong>Google Ads:</strong> {playbook.budgetAndBiddingStarter.googleBidding}
                </p>
                <p className={bodyClass}>
                  <strong>Meta Ads:</strong> {playbook.budgetAndBiddingStarter.metaBidStrategy}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {playbook.budgetAndBiddingStarter.budgetNote}
                  {playbook.budgetAndBiddingStarter.policyNote ? ` ${playbook.budgetAndBiddingStarter.policyNote}` : ""}
                </p>
              </div>
            )}

            {playbook.googleAssetsStarter && (
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Sitelink &amp; callout ideas</h4>
                {playbook.googleAssetsStarter.callouts.length > 0 && (
                  <p className={bodyClass}>
                    <strong>Callouts:</strong> {playbook.googleAssetsStarter.callouts.join(" · ")}
                  </p>
                )}
                {playbook.googleAssetsStarter.sitelinks.length > 0 && (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    <strong>Sitelinks:</strong> {playbook.googleAssetsStarter.sitelinks.map((s) => s.text).join(" · ")}
                  </p>
                )}
              </div>
            )}

            {playbook.aspectRatioBriefs?.length ? (
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Creative aspect-ratio specs</h4>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-xs text-slate-600 dark:text-slate-300">
                  {playbook.aspectRatioBriefs.map((brief) => (
                    <li key={brief.ratio}>
                      <strong>{brief.ratio}</strong> ({brief.placements}): {brief.guidance}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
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

            {playbook.businessFit.notSuitableFor.length > 0 && (
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">When this template may not fit</h4>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-700 dark:text-slate-200">
                  {playbook.businessFit.notSuitableFor.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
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
