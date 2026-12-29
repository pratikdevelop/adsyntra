import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { Show, SignInButton, SignUpButton, UserButton } from "@clerk/nextjs";
import { Suspense } from "react";
import { Reveal } from "@/components/landing/reveal";

export const metadata = {
  title: {
    absolute: "AdSyntra | Manage Google Ads and Meta Ads from one workspace",
  },
  description:
    "AdSyntra brings your Google Ads and Meta Ads campaigns, reporting, and creative work into one workspace. Manage both ad channels without toggling tabs.",
  keywords: [
    "Google Ads",
    "Meta Ads",
    "Facebook Ads",
    "ad campaign management",
    "advertising dashboard",
    "cross-channel reporting",
    "ad analytics",
    "AI ad creative",
    "ad creative generator",
  ],
  openGraph: {
    type: "website",
    siteName: "AdSyntra",
    title: "One workspace for Google Ads and Meta Ads | AdSyntra",
    description:
      "Manage Google Ads and Meta Ads campaigns, understand cross-channel performance, and organize creative work from a single workspace.",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "One workspace for Google Ads and Meta Ads | AdSyntra",
    description:
      "Stop toggling tabs. Run both ad channels from one focused workspace.",
  },
};

function BrandMark({ small = false }: { small?: boolean }) {
  return (
    <span className={small ? "marketing-brand-mark is-small" : "marketing-brand-mark"} aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4" aria-hidden="true">
      <path d="M4.25 10h11.5m-4.75-4.75L15.75 10 11 14.75" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4" aria-hidden="true">
      <path d="m4.5 10.25 3.25 3.25 7.75-7.75" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CrossIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4" aria-hidden="true">
      <path d="m5.5 5.5 9 9m0-9-9 9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ProductPreview() {
  return (
    <div className="marketing-preview-wrap" aria-label="Illustrative preview of the AdSyntra workspace">
      <div className="marketing-preview-orb marketing-preview-orb-one" />
      <div className="marketing-preview-orb marketing-preview-orb-two" />
      <div className="marketing-preview">
        <div className="marketing-preview-topbar">
          <div className="marketing-browser-dots"><i /><i /><i /></div>
          <div className="marketing-browser-address"><span className="marketing-lock">⌑</span> app.adsyntra.com / dashboard</div>
          <span className="marketing-preview-tag">PRODUCT PREVIEW</span>
        </div>
        <div className="marketing-preview-body">
          <aside className="marketing-preview-sidebar">
            <div className="marketing-preview-logo"><BrandMark small /><span>AdSyntra</span></div>
            <span className="marketing-preview-nav-label">WORKSPACE</span>
            <div className="marketing-preview-nav-item active"><span className="preview-nav-icon">◫</span> Overview</div>
            <div className="marketing-preview-nav-item"><span className="preview-nav-icon">▤</span> Campaigns</div>
            <div className="marketing-preview-nav-item"><span className="preview-nav-icon">▧</span> Ads management</div>
            <div className="marketing-preview-nav-item"><span className="preview-nav-icon">◈</span> Asset library</div>
            <span className="marketing-preview-nav-label second">INSIGHTS</span>
            <div className="marketing-preview-nav-item"><span className="preview-nav-icon">⌁</span> Audiences</div>
            <div className="marketing-preview-nav-item"><span className="preview-nav-icon">◎</span> Conversions</div>
            <div className="marketing-preview-sidebar-bottom"><span className="marketing-preview-avatar">A</span><span><b>Ad account</b><small>Workspace preview</small></span></div>
          </aside>
          <div className="marketing-preview-content">
            <div className="marketing-preview-heading">
              <div><small>WORKSPACE OVERVIEW</small><b>Both channels, one view</b></div>
              <span className="marketing-preview-range">Last 30 days ⌄</span>
            </div>
            <div className="marketing-preview-provider-row">
              <span><i className="google-dot">G</i> Google Ads <b>Connected</b></span>
              <span><i className="meta-dot">M</i> Meta Ads <b>Connected</b></span>
            </div>
            <div className="marketing-preview-metrics">
              <div><small>Total spend</small><b>₹1,24,580</b><em>Across connected accounts</em><span className="metric-spark spark-indigo" /></div>
              <div><small>Impressions</small><b>8.42M</b><em>Campaign delivery</em><span className="metric-spark spark-blue" /></div>
              <div><small>Clicks</small><b>42.8K</b><em>Reported clicks</em><span className="metric-spark spark-cyan" /></div>
              <div><small>Conversions</small><b>1,286</b><em>Platform reported</em><span className="metric-spark spark-purple" /></div>
            </div>
            <div className="marketing-preview-chart-card">
              <div className="marketing-preview-chart-head"><span><b>Performance trends</b><small>Compare channel activity</small></span><span className="marketing-preview-legend"><i /> Google <i /> Meta</span></div>
              <svg viewBox="0 0 620 170" role="img" aria-label="Illustrative line chart comparing two advertising channels">
                <defs>
                  <linearGradient id="previewBlueFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#7188fb" stopOpacity=".22"/><stop offset="100%" stopColor="#7188fb" stopOpacity="0"/></linearGradient>
                  <linearGradient id="previewPurpleFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#a78bfa" stopOpacity=".15"/><stop offset="100%" stopColor="#a78bfa" stopOpacity="0"/></linearGradient>
                </defs>
                {[26,66,106,146].map((y) => <line key={y} x1="10" x2="610" y1={y} y2={y} stroke="#e9edf6" strokeDasharray="4 6" />)}
                <path d="M10 125 C45 115 48 102 80 108 S130 85 160 92 S205 66 238 82 S288 60 320 70 S370 42 402 58 S450 50 482 42 S545 29 610 35 L610 150 L10 150Z" fill="url(#previewBlueFill)"/>
                <path d="M10 139 C45 132 55 120 80 124 S132 105 160 115 S205 98 238 105 S286 82 320 95 S367 76 402 88 S451 72 482 80 S545 58 610 65 L610 150 L10 150Z" fill="url(#previewPurpleFill)"/>
                <path className="marketing-chart-line marketing-chart-line-1" d="M10 125 C45 115 48 102 80 108 S130 85 160 92 S205 66 238 82 S288 60 320 70 S370 42 402 58 S450 50 482 42 S545 29 610 35" fill="none" stroke="#647cf3" strokeWidth="3" strokeLinecap="round"/>
                <path className="marketing-chart-line marketing-chart-line-2" d="M10 139 C45 132 55 120 80 124 S132 105 160 115 S205 98 238 105 S286 82 320 95 S367 76 402 88 S451 72 482 80 S545 58 610 65" fill="none" stroke="#9b83ed" strokeWidth="2.6" strokeLinecap="round"/>
              </svg>
              <div className="marketing-preview-chart-labels"><span>01 May</span><span>08 May</span><span>15 May</span><span>22 May</span><span>30 May</span></div>
            </div>
            <div className="marketing-preview-bottom-row">
              <div className="marketing-preview-mini-card"><b>Top campaigns</b><span><i className="google-dot">G</i> Search · Brand <strong>Active</strong></span><span><i className="meta-dot">M</i> Meta · Retargeting <strong>Active</strong></span></div>
              <div className="marketing-preview-mini-card ai-preview"><span className="ai-preview-icon">✦</span><span><b>AI Creative Studio</b><small>Ideas to platform-ready creatives</small></span><ArrowIcon /></div>
            </div>
          </div>
        </div>
      </div>
      <div className="marketing-float-card marketing-float-google"><span className="google-dot">G</span><div><b>Google Ads</b><small>Campaign workspace</small></div><CheckIcon /></div>
      <div className="marketing-float-card marketing-float-meta"><span className="meta-dot">M</span><div><b>Meta Ads</b><small>Performance insights</small></div><CheckIcon /></div>
      <p className="marketing-preview-caption">Illustrative product preview · not live account data</p>
    </div>
  );
}

const PLATFORM_FEATURES = [
  {
    number: "01",
    eyebrow: "CAMPAIGN WORKFLOWS",
    title: "Bring both channels into one workflow.",
    description:
      "Manage Google Ads and Meta Ads campaigns side by side. Each account's settings, budgets and status stay attributed to its provider — nothing gets silently merged.",
    items: ["Campaign workspaces", "Google Ads and Meta Ads", "Clear per-account context"],
    icon: "↗",
    tone: "blue",
  },
  {
    number: "02",
    eyebrow: "CROSS-CHANNEL REPORTING",
    title: "Know what is working. See where.",
    description:
      "Read spend, delivery and conversion metrics across both platforms while keeping provider and currency context in view — no spreadsheets, no CSV exports.",
    items: ["Spend and delivery metrics", "Performance trends", "Provider-level reporting"],
    icon: "⌁",
    tone: "violet",
  },
  {
    number: "03",
    eyebrow: "CREATIVE WORKSPACE",
    title: "Turn creative ideas into ad-ready assets.",
    description:
      "Generate ad copy and creative concepts with AI, then organize assets so your team can reuse them across campaigns, channels, and formats.",
    items: ["AI creative generation", "Shared asset library", "Platform-aware formats"],
    icon: "✳",
    tone: "cyan",
  },
];

const DIFFERENCE_ROWS = [
  { before: "Toggling between Google Ads and Meta Ads", after: "Both platforms in one workspace" },
  { before: "Exporting CSVs to compare performance", after: "Side-by-side channel views" },
  { before: "Copy-pasting creative between tools", after: "Shared asset library across channels" },
  { before: "Screenshotting reports for the team", after: "Live views everyone can see" },
];

const TRUST_POINTS = [
  {
    icon: "◎",
    title: "No new ad accounts",
    description:
      "Connect the Google Ads and Meta Ads accounts you already manage. AdSyntra doesn't create new provider accounts for you.",
  },
  {
    icon: "◈",
    title: "Provider data stays separate",
    description:
      "Each account's campaigns, budgets, and metrics remain attributed to that provider. No mixing, no silent merging.",
  },
  {
    icon: "◫",
    title: "You authorize each account",
    description:
      "AdSyntra only accesses accounts you explicitly connect through the provider's own OAuth flow.",
  },
  {
    icon: "◭",
    title: "Encrypted credentials",
    description:
      "Provider access tokens are stored encrypted and never shared between platforms or across users.",
  },
];

const WORKFLOW_STEPS = [
  { number: "01", title: "Connect your accounts", description: "Link the Google Ads and Meta Ads accounts you already have access to — no new ad accounts needed." },
  { number: "02", title: "Work in one place", description: "Move between campaign management, audiences, creative assets, and tracking workflows without leaving the workspace." },
  { number: "03", title: "Understand performance", description: "Use cross-channel reporting views to see what's working, where, and by how much — then decide what to do next." },
];

const FAQ_ITEMS = [
  {
    q: "Do I need to create new ad accounts?",
    a: "No. AdSyntra connects to the Google Ads and Meta Ads accounts you already manage. Your campaigns, budgets, and data stay in your provider accounts — AdSyntra never creates new ad accounts on your behalf.",
  },
  {
    q: "What can I actually do in AdSyntra?",
    a: "Manage campaigns across both channels from one workspace, compare performance side by side, generate ad creative with AI, organize assets in a shared library, and track audiences and conversions across providers.",
  },
  {
    q: "Can I use only one platform?",
    a: "Yes. Connect Google Ads, Meta Ads, or both. AdSyntra works with whichever channels you manage — you don't have to use both to get value.",
  },
  {
    q: "How does AdSyntra access my accounts?",
    a: "You authorize each account individually through the provider's own OAuth flow. AdSyntra only accesses the accounts you explicitly connect, and you can disconnect any account at any time from Provider Settings.",
  },
  {
    q: "Is my data secure?",
    a: "Provider access tokens are stored encrypted. Your campaigns, budgets, and metrics stay in your provider accounts — AdSyntra reads them, doesn't own them. No data is shared between providers.",
  },
  {
    q: "Will it replace Google Ads or Meta Ads?",
    a: "No. AdSyntra is a workspace on top of those platforms. You keep using their UIs, their billing, and their reporting — AdSyntra gives you a single place to see and manage work across both.",
  },
  {
    q: "Is AdSyntra free to start?",
    a: "Yes. Create an account, connect your existing provider accounts, and start using the workspace. No credit card required to get started, and no new ad accounts are created for you.",
  },
];

export default async function Home() {
  const { userId } = await auth();
  if (userId) redirect("/dashboard");

  return (
    <div className="marketing-site min-h-screen overflow-hidden">
      <style>{`
        /* ── Hero entrance ─────────────────────────────── */
        @keyframes mHeroFadeUp {
          from { opacity: 0; transform: translateY(22px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .marketing-hero-copy > * {
          animation: mHeroFadeUp 0.8s cubic-bezier(0.16, 1, 0.3, 1) both;
        }
        .marketing-hero-copy > *:nth-child(1) { animation-delay: 0.10s; }
        .marketing-hero-copy > *:nth-child(2) { animation-delay: 0.20s; }
        .marketing-hero-copy > *:nth-child(3) { animation-delay: 0.30s; }
        .marketing-hero-copy > *:nth-child(4) { animation-delay: 0.40s; }
        .marketing-hero-copy > *:nth-child(5) { animation-delay: 0.50s; }

        /* ── Preview entrance + motion ─────────────────── */
        @keyframes mPreviewIn {
          from { opacity: 0; transform: translateY(32px) scale(0.96); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        .marketing-preview-wrap {
          animation: mPreviewIn 1.05s cubic-bezier(0.16, 1, 0.3, 1) 0.35s both;
        }

        @keyframes mFloatCard {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-10px); }
        }
        .marketing-float-google { animation: mFloatCard 5s ease-in-out infinite 0.2s; }
        .marketing-float-meta { animation: mFloatCard 5s ease-in-out infinite 1.1s; }

        @keyframes mDriftOrb {
          0%, 100% { transform: translate(0, 0); }
          50% { transform: translate(22px, -16px); }
        }
        .marketing-preview-orb-one { animation: mDriftOrb 12s ease-in-out infinite; }
        .marketing-preview-orb-two { animation: mDriftOrb 14s ease-in-out infinite reverse; }

        /* ── Chart line draw-in ────────────────────────── */
        @keyframes mDrawLine {
          from { stroke-dashoffset: 1400; }
          to { stroke-dashoffset: 0; }
        }
        .marketing-chart-line {
          stroke-dasharray: 1400;
          stroke-dashoffset: 1400;
        }
        .marketing-chart-line-1 {
          animation: mDrawLine 2.4s cubic-bezier(0.16, 1, 0.3, 1) 0.9s forwards;
        }
        .marketing-chart-line-2 {
          animation: mDrawLine 2.4s cubic-bezier(0.16, 1, 0.3, 1) 1.15s forwards;
        }

        /* ── Kicker pulse ──────────────────────────────── */
        @keyframes mKickerPulse {
          0%, 100% { box-shadow: 0 0 0 0 rgba(79, 70, 229, 0.55); }
          50% { box-shadow: 0 0 0 8px rgba(79, 70, 229, 0); }
        }
        .marketing-kicker-pulse { animation: mKickerPulse 2s ease-in-out infinite; }

        /* ── Feature card hover ────────────────────────── */
        .marketing-feature-card {
          transition: transform 0.35s cubic-bezier(0.16, 1, 0.3, 1),
                      box-shadow 0.35s ease,
                      border-color 0.35s ease;
        }
        .marketing-feature-card:hover {
          transform: translateY(-6px);
          box-shadow: 0 20px 40px -16px rgba(79, 70, 229, 0.2);
        }

        /* ── Buttons hover ─────────────────────────────── */
        .marketing-primary-button,
        .marketing-header-cta,
        .marketing-cta-button,
        .marketing-secondary-button {
          transition: transform 0.2s ease,
                      box-shadow 0.2s ease,
                      background-color 0.2s ease;
        }
        .marketing-primary-button:hover,
        .marketing-header-cta:hover,
        .marketing-cta-button:hover {
          transform: translateY(-2px);
          box-shadow: 0 12px 28px rgba(79, 70, 229, 0.35);
        }
        .marketing-secondary-button:hover {
          transform: translateY(-2px);
        }

        /* ── CTA glow pulse ────────────────────────────── */
        @keyframes mPulseGlow {
          0%, 100% { opacity: 0.55; transform: scale(1); }
          50% { opacity: 0.95; transform: scale(1.06); }
        }
        .marketing-cta-glow { animation: mPulseGlow 4.5s ease-in-out infinite; }

        /* ── FAQ accordion ─────────────────────────────── */
        .marketing-faq-item summary {
          list-style: none;
          cursor: pointer;
          display: flex;
          align-items: center;
          gap: 1rem;
          padding: 1.25rem 0;
          font-size: 0.9375rem;
          font-weight: 600;
          color: #0F172A;
          line-height: 1.45;
        }
        .marketing-faq-item summary::-webkit-details-marker { display: none; }
        .marketing-faq-item summary::after {
          content: '+';
          margin-left: auto;
          color: #94A3B8;
          font-size: 1.35rem;
          font-weight: 300;
          line-height: 1;
          flex-shrink: 0;
          transition: transform 0.25s ease, color 0.2s ease;
        }
        .marketing-faq-item[open] summary::after {
          content: '−';
          color: #4F46E5;
        }
        .marketing-faq-item[open] > p {
          animation: mFaqIn 0.35s cubic-bezier(0.16, 1, 0.3, 1);
        }
        @keyframes mFaqIn {
          from { opacity: 0; transform: translateY(-6px); }
          to { opacity: 1; transform: translateY(0); }
        }

        /* ── Trust / difference card hover ─────────────── */
        .marketing-trust-card {
          transition: transform 0.3s cubic-bezier(0.16, 1, 0.3, 1),
                      box-shadow 0.3s ease,
                      border-color 0.3s ease;
        }
        .marketing-trust-card:hover {
          transform: translateY(-4px);
          border-color: #CBD5E1;
          box-shadow: 0 14px 28px -12px rgba(15, 23, 42, 0.1);
        }

        /* ── Workflow step hover ───────────────────────── */
        .marketing-step {
          transition: transform 0.3s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .marketing-step:hover {
          transform: translateX(4px);
        }

        /* ── Reduced motion ────────────────────────────── */
        @media (prefers-reduced-motion: reduce) {
          *, *::before, *::after {
            animation-duration: 0.01ms !important;
            animation-iteration-count: 1 !important;
            transition-duration: 0.01ms !important;
          }
        }
      `}</style>

      <header className="marketing-header">
        <div className="marketing-header-inner">
          <a href="/" className="marketing-brand" aria-label="AdSyntra home">
            <BrandMark />
            <span><b>AdSyntra</b><small>UNIFIED ADS WORKSPACE</small></span>
          </a>

          <nav className="marketing-nav" aria-label="Main navigation">
            <a href="#platform">Platform</a>
            <a href="#difference">Why AdSyntra</a>
            <a href="#features">Features</a>
            <a href="#workflow">How it works</a>
            <a href="#faq">FAQ</a>
          </nav>

          <Suspense fallback={<div className="h-10 w-28" />}>
            <div className="marketing-header-actions">
              <Show when="signed-out">
                <SignInButton mode="modal" forceRedirectUrl="/dashboard">
                  <button className="marketing-login">Log in</button>
                </SignInButton>
                <SignUpButton mode="modal" forceRedirectUrl="/onboarding">
                  <button className="marketing-header-cta">Get started <ArrowIcon /></button>
                </SignUpButton>
              </Show>
              <Show when="signed-in">
                <UserButton appearance={{ elements: { avatarBox: "h-9 w-9" } }} />
              </Show>
            </div>
          </Suspense>
        </div>
      </header>

      <main>
        {/* ── HERO ─────────────────────────────────────── */}
        <section className="marketing-hero" id="platform">
          <div className="marketing-hero-grid" aria-hidden="true" />
          <div className="marketing-hero-inner">
            <div className="marketing-hero-copy">
              <div className="marketing-kicker"><span className="marketing-kicker-pulse" /> ONE WORKSPACE FOR GOOGLE ADS + META ADS</div>
              <h1>Two ad platforms.<br /><span>One command center.</span></h1>
              <p className="marketing-hero-description">
                Manage Google Ads and Meta Ads campaigns from one workspace. Compare performance,
                reuse creative, and stop toggling tabs or exporting CSVs — all without losing
                which account is which.
              </p>
              <div className="marketing-hero-actions">
                <SignUpButton mode="modal" forceRedirectUrl="/onboarding">
                  <button className="marketing-primary-button">Start for free <ArrowIcon /></button>
                </SignUpButton>
                <SignInButton mode="modal" forceRedirectUrl="/dashboard">
                  <button className="marketing-secondary-button">Explore your workspace</button>
                </SignInButton>
              </div>
              <div className="marketing-hero-note"><CheckIcon /> No new ad accounts <span>·</span> Connect what you already manage <span>·</span> Provider data stays separate</div>
            </div>
            <ProductPreview />
          </div>
        </section>

        {/* ── PLATFORM STRIP ───────────────────────────── */}
        <section className="marketing-platform-strip" aria-label="Supported advertising platforms">
          <p>WORKS WITH YOUR EXISTING ACCOUNTS</p>
          <div><span className="google-dot">G</span><b>Google Ads</b><i /> <span className="meta-dot">M</span><b>Meta Ads</b><small>One workspace. Your accounts. No new ad logins.</small></div>
        </section>

        {/* ── DIFFERENCE (new) ─────────────────────────── */}
        <Reveal>
          <section
            className="marketing-section"
            id="difference"
            aria-label="What changes with AdSyntra"
            style={{ padding: "5rem 1.5rem" }}
          >
            <div className="marketing-section-heading" style={{ textAlign: "center", maxWidth: "44rem", margin: "0 auto 3rem" }}>
              <span className="marketing-section-kicker">THE ADSYNTRA DIFFERENCE</span>
              <h2 style={{ fontSize: "clamp(1.75rem, 3vw, 2.5rem)", lineHeight: 1.1, letterSpacing: "-0.03em", margin: "0.75rem 0 1rem" }}>
                What changes when both channels<br /><span style={{ color: "#4F46E5" }}>live in one workspace.</span>
              </h2>
              <p style={{ color: "#64748B", fontSize: "1rem", lineHeight: 1.65, margin: 0 }}>
                AdSyntra doesn&apos;t just show two dashboards side by side. It changes how you
                work across channels — so you stop doing the same things twice.
              </p>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "minmax(0, 1fr)",
                gap: "2.5rem",
                maxWidth: "62rem",
                margin: "0 auto",
                alignItems: "center",
              }}
            >
              {/* Before column */}
              <div
                style={{
                  padding: "2rem 2.25rem",
                  borderRadius: "20px",
                  border: "1px solid #E2E8F0",
                  background: "#F8FAFC",
                }}
              >
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.5rem",
                    padding: "0.35rem 0.75rem",
                    borderRadius: "999px",
                    background: "#FFFFFF",
                    border: "1px solid #E2E8F0",
                    fontSize: "0.6875rem",
                    fontWeight: 700,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    color: "#94A3B8",
                    marginBottom: "1.5rem",
                  }}
                >
                  Without AdSyntra
                </div>
                <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: "1.1rem" }}>
                  {DIFFERENCE_ROWS.map((row) => (
                    <li key={row.before} style={{ display: "flex", alignItems: "flex-start", gap: "0.85rem", fontSize: "0.9375rem", color: "#64748B", lineHeight: 1.5 }}>
                      <span style={{
                        width: "22px",
                        height: "22px",
                        borderRadius: "50%",
                        background: "#FEE2E2",
                        color: "#DC2626",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                        marginTop: "1px",
                      }}>
                        <CrossIcon />
                      </span>
                      <span>{row.before}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* After column */}
              <div
                style={{
                  padding: "2rem 2.25rem",
                  borderRadius: "20px",
                  border: "1px solid #C7D2FE",
                  background: "linear-gradient(135deg, #EEF2FF 0%, #F5F3FF 100%)",
                }}
              >
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.5rem",
                    padding: "0.35rem 0.75rem",
                    borderRadius: "999px",
                    background: "#4F46E5",
                    color: "#FFFFFF",
                    fontSize: "0.6875rem",
                    fontWeight: 700,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    marginBottom: "1.5rem",
                  }}
                >
                  With AdSyntra
                </div>
                <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: "1.1rem" }}>
                  {DIFFERENCE_ROWS.map((row) => (
                    <li key={row.after} style={{ display: "flex", alignItems: "flex-start", gap: "0.85rem", fontSize: "0.9375rem", color: "#0F172A", fontWeight: 500, lineHeight: 1.5 }}>
                      <span style={{
                        width: "22px",
                        height: "22px",
                        borderRadius: "50%",
                        background: "#4F46E5",
                        color: "#FFFFFF",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                        marginTop: "1px",
                      }}>
                        <CheckIcon />
                      </span>
                      <span>{row.after}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        </Reveal>

        {/* ── FEATURES ─────────────────────────────────── */}
        <Reveal>
          <section className="marketing-section marketing-features" id="features">
            <div className="marketing-section-heading">
              <span className="marketing-section-kicker">THE ADSYNTRA WORKSPACE</span>
              <h2>Less switching.<br /><span>More momentum.</span></h2>
              <p>Campaign management, cross-channel reporting and creative workflows — working side by side.</p>
            </div>
            <div className="marketing-feature-grid">
              {PLATFORM_FEATURES.map((feature) => (
                <article key={feature.number} className={`marketing-feature-card tone-${feature.tone}`}>
                  <div className="marketing-feature-top"><span>{feature.number} / WORKSPACE</span><i>{feature.icon}</i></div>
                  <div className="marketing-feature-art" aria-hidden="true">
                    <div className="feature-art-window"><span /><span /><span /></div>
                    <div className="feature-art-lines"><i /><i /><i /></div>
                    <div className="feature-art-orbit" />
                  </div>
                  <span className="marketing-feature-eyebrow">{feature.eyebrow}</span>
                  <h3>{feature.title}</h3>
                  <p>{feature.description}</p>
                  <ul>{feature.items.map((item) => <li key={item}><CheckIcon />{item}</li>)}</ul>
                </article>
              ))}
            </div>
          </section>
        </Reveal>

        {/* ── TRUST ────────────────────────────────────── */}
        <Reveal>
          <section
            className="marketing-section"
            id="trust"
            aria-label="Data and account safety"
            style={{ padding: "5rem 1.5rem" }}
          >
            <div className="marketing-section-heading" style={{ textAlign: "center", maxWidth: "44rem", margin: "0 auto 3rem" }}>
              <span className="marketing-section-kicker">YOUR ACCOUNTS. YOUR DATA.</span>
              <h2 style={{ fontSize: "clamp(1.75rem, 3vw, 2.5rem)", lineHeight: 1.1, letterSpacing: "-0.03em", margin: "0.75rem 0 1rem" }}>
                AdSyntra doesn&apos;t own your data.<br /><span style={{ color: "#4F46E5" }}>You do.</span>
              </h2>
              <p style={{ color: "#64748B", fontSize: "1rem", lineHeight: 1.65, margin: 0 }}>
                AdSyntra is a workspace on top of the accounts you already manage. We don&apos;t
                create new ad accounts, we don&apos;t take ownership of your campaigns, and we
                don&apos;t share data between providers.
              </p>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                gap: "1.25rem",
                maxWidth: "72rem",
                margin: "0 auto",
              }}
            >
              {TRUST_POINTS.map((point) => (
                <article
                  key={point.title}
                  className="marketing-trust-card"
                  style={{
                    padding: "1.75rem",
                    borderRadius: "16px",
                    border: "1px solid #E2E8F0",
                    background: "#FFFFFF",
                  }}
                >
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: "10px",
                      background: "#EEF2FF",
                      color: "#4F46E5",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "1.25rem",
                      marginBottom: "1rem",
                    }}
                    aria-hidden="true"
                  >
                    {point.icon}
                  </div>
                  <h3 style={{ fontSize: "1.0625rem", fontWeight: 700, color: "#0F172A", marginBottom: "0.5rem", lineHeight: 1.3 }}>
                    {point.title}
                  </h3>
                  <p style={{ fontSize: "0.9375rem", color: "#64748B", lineHeight: 1.6, margin: 0 }}>
                    {point.description}
                  </p>
                </article>
              ))}
            </div>
          </section>
        </Reveal>

        {/* ── WORKFLOW ─────────────────────────────────── */}
        <Reveal>
          <section className="marketing-workflow-section" id="workflow">
            <div className="marketing-workflow-inner">
              <div className="marketing-workflow-intro">
                <span className="marketing-section-kicker">A CLEARER WAY TO WORK</span>
                <h2>Connect your channels.<br />Keep your focus.</h2>
                <p>AdSyntra gives your team a consistent place to manage advertising work across platforms — without hiding which provider each account or metric comes from.</p>
                <a href="#get-started" className="marketing-inline-link">Bring your workflow together <ArrowIcon /></a>
              </div>
              <div className="marketing-steps">
                {WORKFLOW_STEPS.map((step) => (
                  <div className="marketing-step" key={step.number}>
                    <span className="marketing-step-number">{step.number}</span>
                    <div><h3>{step.title}</h3><p>{step.description}</p></div>
                    <ArrowIcon />
                  </div>
                ))}
              </div>
            </div>
          </section>
        </Reveal>

        {/* ── FAQ ──────────────────────────────────────── */}
        <Reveal>
          <section
            className="marketing-section"
            id="faq"
            aria-label="Frequently asked questions"
            style={{ padding: "5rem 1.5rem" }}
          >
            <div className="marketing-section-heading" style={{ textAlign: "center", maxWidth: "44rem", margin: "0 auto 3rem" }}>
              <span className="marketing-section-kicker">COMMON QUESTIONS</span>
              <h2 style={{ fontSize: "clamp(1.75rem, 3vw, 2.5rem)", lineHeight: 1.1, letterSpacing: "-0.03em", margin: "0.75rem 0 1rem" }}>
                Answers before you start.
              </h2>
              <p style={{ color: "#64748B", fontSize: "1rem", lineHeight: 1.65, margin: 0 }}>
                What you need to know about connecting your ad accounts and using AdSyntra.
              </p>
            </div>
            <div style={{ maxWidth: "48rem", margin: "0 auto", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              {FAQ_ITEMS.map((item) => (
                <details
                  key={item.q}
                  className="marketing-faq-item"
                  style={{
                    borderRadius: "12px",
                    border: "1px solid #E2E8F0",
                    background: "#FFFFFF",
                    padding: "0 1.5rem",
                    transition: "border-color 0.2s ease, box-shadow 0.2s ease",
                  }}
                >
                  <summary>{item.q}</summary>
                  <p
                    style={{
                      margin: "0 0 1.25rem",
                      fontSize: "0.9375rem",
                      color: "#64748B",
                      lineHeight: 1.65,
                    }}
                  >
                    {item.a}
                  </p>
                </details>
              ))}
            </div>
          </section>
        </Reveal>

        {/* ── CTA ──────────────────────────────────────── */}
        <section className="marketing-cta-section" id="get-started">
          <div className="marketing-cta-glow" aria-hidden="true" />
          <div className="marketing-cta-content">
            <BrandMark />
            <span className="marketing-section-kicker">READY TO START?</span>
            <h2>Bring Google Ads and Meta Ads<br />into one focused workspace.</h2>
            <p>Connect the accounts you already manage and start working across both channels in minutes.</p>
            <SignUpButton mode="modal" forceRedirectUrl="/onboarding">
              <button className="marketing-cta-button">Create your account <ArrowIcon /></button>
            </SignUpButton>
            <small>No new ad accounts · Connect what you already manage · Your data stays with providers</small>
          </div>
        </section>
      </main>

      <footer className="marketing-footer">
        <div className="marketing-footer-inner">
          <a href="/" className="marketing-brand"><BrandMark small /><span><b>AdSyntra</b><small>UNIFIED ADS WORKSPACE</small></span></a>
          <p>One workspace for Google Ads and Meta Ads workflows.</p>
          <div>
            <a href="#platform">Platform</a>
            <a href="#difference">Why AdSyntra</a>
            <a href="#features">Features</a>
            <a href="#workflow">How it works</a>
            <a href="#faq">FAQ</a>
            <a href="#get-started">Get started</a>
          </div>
          <small>© {new Date().getFullYear()} AdSyntra. All rights reserved.</small>
        </div>
      </footer>
    </div>
  );
}