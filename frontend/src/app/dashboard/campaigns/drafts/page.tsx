import Link from "next/link";
import CampaignsPage from "../page";

export default function CampaignDraftsRoute() {
  return (
    <>
      <section className="mx-auto mb-5 max-w-7xl rounded-xl border border-violet-200 bg-violet-50 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-violet-700">AI campaign planning</p>
            <h2 className="mt-1 text-base font-bold text-violet-950">Resume your saved AI campaign draft</h2>
            <p className="mt-1 text-xs leading-5 text-violet-900">Reopen the strategy and provider-specific planning settings saved during onboarding.</p>
          </div>
          <Link href="/dashboard/campaigns/ai-draft" className="inline-flex rounded-lg bg-violet-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-800">
            View saved AI draft
          </Link>
        </div>
      </section>
      <CampaignsPage
        initialStatusFilter="DRAFT"
        pageTitle="Campaign Drafts"
        pageDescription="Continue preparing saved Google Ads and Meta Ads campaigns. Drafts are stored locally in this prototype; no provider changes are made until a live integration is connected."
      />
    </>
  );
}
