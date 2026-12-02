import Link from "next/link";
import type { ReactNode } from "react";

type PublicLegalPageProps = {
  title: string;
  summary: string;
  lastUpdated: string;
  children: ReactNode;
};

export function LegalSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="scroll-mt-24 border-b border-slate-100 pb-8 last:border-0 last:pb-0">
      <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
        {title}
      </h2>
      <div className="mt-3 space-y-3 text-sm leading-7 text-slate-600 [&_a]:font-medium [&_a]:text-indigo-700 [&_a]:underline [&_a]:underline-offset-4 [&_li]:pl-1 [&_strong]:font-semibold [&_strong]:text-slate-800">
        {children}
      </div>
    </section>
  );
}

export function PublicLegalPage({
  title,
  summary,
  lastUpdated,
  children,
}: PublicLegalPageProps) {
  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-50 text-slate-900">
      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 sm:px-6">
          <Link href="/" aria-label="AdSyntra home" className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-sm font-bold text-white shadow-md shadow-blue-500/20">
              AS
            </span>
            <span>
              <span className="block text-sm font-bold tracking-tight text-slate-900">
                AdSyntra
              </span>
              <span className="block text-[11px] leading-none text-slate-500">
                Unified Ads Platform
              </span>
            </span>
          </Link>

          <nav aria-label="Legal navigation" className="flex items-center gap-4 text-sm font-medium">
            <Link href="/" className="text-slate-600 transition hover:text-slate-950">
              Home
            </Link>
            <Link href="/privacy-policy" className="hidden text-slate-600 transition hover:text-slate-950 sm:inline">
              Privacy
            </Link>
            <Link href="/terms" className="hidden text-slate-600 transition hover:text-slate-950 sm:inline">
              Terms
            </Link>
            <Link
              href="/"
              className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 sm:text-sm"
            >
              Back to AdSyntra
            </Link>
          </nav>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-5xl px-5 py-12 sm:px-6 sm:py-16">
        <div className="mb-8">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-indigo-600">
            AdSyntra · Legal
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
            {title}
          </h1>
          <p className="mt-4 max-w-3xl text-base leading-7 text-slate-600">
            {summary}
          </p>
          <p className="mt-4 text-xs font-medium text-slate-500">
            Last updated: {lastUpdated}
          </p>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
          <div className="space-y-8">{children}</div>
        </div>

        <footer className="mt-10 flex flex-col gap-4 border-t border-slate-200 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} AdSyntra. All rights reserved.</p>
          <nav aria-label="Footer legal links" className="flex flex-wrap gap-x-5 gap-y-2">
            <Link href="/" className="transition hover:text-slate-900">Home</Link>
            <Link href="/privacy-policy" className="transition hover:text-slate-900">Privacy Policy</Link>
            <Link href="/terms" className="transition hover:text-slate-900">Terms of Service</Link>
            <a href="mailto:pratik.profilics@gmail.com" className="transition hover:text-slate-900">Contact</a>
          </nav>
        </footer>
      </main>
    </div>
  );
}
