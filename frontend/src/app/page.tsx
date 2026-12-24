import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { Show, SignInButton, SignUpButton, UserButton } from "@clerk/nextjs";
import { Suspense } from "react";

export const metadata = {
  title: {
    absolute: "AdSyntra | Two Ad Platforms. One Command Center.",
    absolute: "AdSyntra | One Workspace for Google Ads & Meta Ads",
  },
  description:
    "Bring Google Ads and Meta Ads campaign workflows, performance reporting and creative assets together in one clear workspace.",
    "Bring Google Ads and Meta Ads campaign workflows, performance reporting and creative assets together in one clear workspace.",
  openGraph: {
    type: "website",
    siteName: "AdSyntra",
    title: "Two ad platforms. One command center. | AdSyntra",
    description:
      "Manage Google Ads and Meta Ads workflows, understand performance and organize creative work from one workspace.",
    locale: "en_US",
  },
  twitter: {
    card: "summary",
    title: "One workspace for every ad channel | AdSyntra",
    description:
      "Bring your Google Ads and Meta Ads workflows together with AdSyntra.",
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
              <div><small>MONDAY, WORKSPACE OVERVIEW</small><b>Performance overview</b></div>
              <span className="marketing-preview-range">Last 30 days⌄</span>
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
                <path d="M10 125 C45 115 48 102 80 108 S130 85 160 92 S205 66 238 82 S288 60 320 70 S370 42 402 58 S450 50 482 42 S545 29 610 35" fill="none" stroke="#647cf3" strokeWidth="3" strokeLinecap="round"/>
                <path d="M10 139 C45 132 55 120 80 124 S132 105 160 115 S205 98 238 105 S286 82 320 95 S367 76 402 88 S451 72 482 80 S545 58 610 65" fill="none" stroke="#9b83ed" strokeWidth="2.6" strokeLinecap="round"/>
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
      "Keep campaigns, ads and account context close at hand as you work across Google Ads and Meta Ads.",
    items: ["Campaign workspaces", "Google Ads and Meta Ads", "Clear account context"],
    icon: "↗",
    tone: "blue",
  },
  {
    number: "02",
    eyebrow: "CROSS-CHANNEL REPORTING",
    title: "Know what is working. See where.",
    description:
      "Read performance across connected accounts while keeping provider, account and currency context in view.",
    items: ["Spend and delivery metrics", "Performance trends", "Provider-level reporting"],
    icon: "⌁",
    tone: "violet",
  },
  {
    number: "03",
    eyebrow: "CREATIVE WORKSPACE",
    title: "Turn creative ideas into ad-ready assets.",
    description:
      "Build on your ideas with AI-assisted creative workflows, then keep campaign assets organized and ready to use.",
    items: ["AI creative generation", "Asset library", "Platform-aware formats"],
    icon: "✳",
    tone: "cyan",
  },
];

const WORKFLOW_STEPS = [
  { number: "01", title: "Connect your accounts", description: "Link the Google Ads and Meta Ads accounts you already have access to." },
  { number: "02", title: "Work in one place", description: "Move between campaign management, audiences, assets and tracking workflows." },
  { number: "03", title: "Understand performance", description: "Use reporting views to review channel activity and make informed decisions." },
];

export default async function Home() {
  const { userId } = await auth();
  if (userId) redirect("/dashboard");

  return (
    <div className="marketing-site min-h-screen overflow-hidden">
      <header className="marketing-header">
        <div className="marketing-header-inner">
          <a href="/" className="marketing-brand" aria-label="AdSyntra home">
            <BrandMark />
            <span><b>AdSyntra</b><small>UNIFIED ADS WORKSPACE</small></span>
          </a>

          <nav className="marketing-nav" aria-label="Main navigation">
            <a href="#platform">Platform</a>
            <a href="#features">Features</a>
            <a href="#workflow">How it works</a>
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
        <section className="marketing-hero" id="platform">
          <div className="marketing-hero-grid" aria-hidden="true" />
          <div className="marketing-hero-inner">
            <div className="marketing-hero-copy">
              <div className="marketing-kicker"><span className="marketing-kicker-pulse" /> GOOGLE ADS + META ADS, TOGETHER</div>
              <h1>Two ad platforms.<br /><span>One command center.</span></h1>
              <p className="marketing-hero-description">
                Plan campaigns, shape creatives and understand performance without
                bouncing between Google Ads and Meta Ads.
              </p>
              <div className="marketing-hero-actions">
                <SignUpButton mode="modal" forceRedirectUrl="/onboarding">
                  <button className="marketing-primary-button">Start for free <ArrowIcon /></button>
                </SignUpButton>
                <SignInButton mode="modal" forceRedirectUrl="/dashboard">
                  <button className="marketing-secondary-button">Explore your workspace</button>
                </SignInButton>
              </div>
              <div className="marketing-hero-note"><CheckIcon /> Connect the accounts you already use <span>·</span> Keep provider data distinct</div>
            </div>
            <ProductPreview />
          </div>
        </section>

        <section className="marketing-platform-strip" aria-label="Supported advertising platforms">
          <p>BUILT AROUND YOUR ADVERTISING WORKFLOWS</p>
          <div><span className="google-dot">G</span><b>Google Ads</b><i /> <span className="meta-dot">M</span><b>Meta Ads</b><small>One workspace. Your existing accounts.</small></div>
        </section>

        <section className="marketing-section marketing-features" id="features">
          <div className="marketing-section-heading">
            <span className="marketing-section-kicker">THE AD SYNTRA WORKSPACE</span>
            <h2>Less switching.<br /><span>More momentum.</span></h2>
            <p>Campaign management, cross-channel reporting and creative workflows—working side by side.</p>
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

        <section className="marketing-workflow-section" id="workflow">
          <div className="marketing-workflow-inner">
            <div className="marketing-workflow-intro">
              <span className="marketing-section-kicker">A CLEARER WAY TO WORK</span>
              <h2>Connect your channels.<br />Keep your focus.</h2>
              <p>AdSyntra gives your team a consistent place to manage advertising work across platforms—without hiding which provider each account or metric comes from.</p>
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

        <section className="marketing-cta-section" id="get-started">
          <div className="marketing-cta-glow" aria-hidden="true" />
          <div className="marketing-cta-content">
            <BrandMark />
            <span className="marketing-section-kicker">ONE WORKSPACE FOR YOUR AD OPERATIONS</span>
            <h2>Make every campaign move<br />with more clarity.</h2>
            <p>Bring the Google Ads and Meta Ads accounts you already manage into one focused workspace.</p>
            <SignUpButton mode="modal" forceRedirectUrl="/onboarding">
              <button className="marketing-cta-button">Create your AdSyntra account <ArrowIcon /></button>
            </SignUpButton>
            <small>No provider account is created for you. Connect accounts you already have access to.</small>
          </div>
        </section>
      </main>

      <footer className="marketing-footer">
        <div className="marketing-footer-inner">
          <a href="/" className="marketing-brand"><BrandMark small /><span><b>AdSyntra</b><small>UNIFIED ADS WORKSPACE</small></span></a>
          <p>One workspace for Google Ads and Meta Ads workflows.</p>
          <div><a href="#platform">Platform</a><a href="#features">Features</a><a href="#workflow">How it works</a><a href="#get-started">Get started</a></div>
          <small>© {new Date().getFullYear()} AdSyntra. All rights reserved.</small>
        </div>
      </footer>
    </div>
  );
}
