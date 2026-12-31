# AdSyntra Campaign Template Quality Review (`TEMPLATE_QUALITY_REVIEW.md`)

**Date:** 2026-12-30  
**Scope:** [campaign-template.catalog.ts](file:///home/salt/Downloads/AdSyntra/api/src/campaign-templates/campaign-template.catalog.ts), [campaign-template.service.ts](file:///home/salt/Downloads/AdSyntra/api/src/campaign-templates/campaign-template.service.ts), [campaign-template.types.ts](file:///home/salt/Downloads/AdSyntra/api/src/campaign-templates/campaign-template.types.ts), [campaign-capability.data.ts](file:///home/salt/Downloads/AdSyntra/api/src/campaign-capabilities/campaign-capability.data.ts), [frontend/src/features/campaign-template-picker/](file:///home/salt/Downloads/AdSyntra/frontend/src/features/campaign-template-picker/campaign-template-picker.types.ts), and reference docs ([provider-api-contract-audit-2026-12-18.md](file:///home/salt/Downloads/AdSyntra/docs/ai-campaign-setup/provider-api-contract-audit-2026-12-18.md), [campaign-template-verification.md](file:///home/salt/Downloads/AdSyntra/docs/campaign-template-verification.md)).

---

## Executive Summary

All **29** catalog entries (`23` `ACTIVE` playbooks + `6` `DEPRECATED` generic starters) satisfy baseline schema invariants today, **but read like conservative engineering stubs rather than launch-ready advertiser playbooks**:
1. **Sparse RSA & PMax Copy Assets:** Every active template ships only **3–4 Google headlines** (well short of Google Ads RSA best-practice variety of 6–10 distinct value/intent/CTA angles within 30 characters) and **2 dry descriptions** (below the 3–4 RSA / 3–5 PMax descriptions recommended for asset combinations).
2. **Cookie-Cutter Keywords & Missing Negative Keywords:** Six active playbooks (`apparel-first-time-customer-acquisition`, `local-service-consultation-requests`, `education-course-discovery`, `saas-free-trial-signups`, `hospitality-venue-discovery`, `hospitality-experience-promotion`) reuse the exact same generic triplet `["[confirmed offering] [location if applicable]", "[business name] [offering]", "[customer need] [offering]"]`. Furthermore, **17 of the 23 active Search/PMax playbooks have `negativeKeywordThemes: []`**, leaving common wasted-spend queries (`free`, `jobs`, `careers`, `DIY`, `pdf`, `salary`, `rent` vs `buy`) unaddressed.
3. **Single Dry Meta Text & Missing Aspect-Ratio / Extension Starters:** Every template ships one single-line textbook `metaPrimaryText` (`84–123` chars) with no short-punch vs. long storytelling/direct-response variants, no **9:16** Reels/Stories vs. **4:5**/**1:1** Feed creative briefs, and no Google **sitelink** or **callout** starter ideas.
4. **Missing Currency-Aware Bidding/Budget & Pre-Launch Checklists:** Templates lack practical **bestFor / avoidIf / mustCustomize** checklists cleanly surfaced on cards/builder, as well as starting **bidding strategy + currency-aware daily budget floor notes** (without inventing provider IDs or fake KPIs).
5. **Major Underserved Vertical & Campaign-Type Gaps:**
   - **0 active templates** for **Local Clinics / Healthcare Appointments** (`HEALTHCARE` currently falls through to `general-website-traffic`), **Salons / Gyms / Wellness** (`BEAUTY` / `SPORTS`), **Restaurant / Cafe Store Visits & Dining** (`FOOD_AND_BEVERAGE`), and **E-commerce Remarketing**!
   - **0 active Google Display** and **0 active Google Demand Gen** playbooks (`22` active templates are Search + `1` PMax), even though both `googleAds.display` and `googleAds.demandGen` are marked `IMPLEMENTED_IN_SOURCE` in `campaign-capability.data.ts`.
6. **Misleading Author Metadata in Source Catalog:** In `campaign-template.catalog.ts:1250-1600`, `searchPlaybook()` calls override Meta `availability` via `resolveMetaTemplateCapability()`, yet the hardcoded input objects still contain stale `limitation: "Preview only..."` copy that contradicts runtime behavior.

---

## Audit Against Google Ads, Meta Ads & Practical Advertiser Standards

### 1. Google Ads Readiness Audit

| Check | Current State Across 23 Active Templates | Gap / Issue Found | Fix Plan |
|---|---|---|---|
| **Objective ↔ Campaign Type** | 22 Search (`SALES`, `LEADS`, `WEBSITE_TRAFFIC`) + 1 PMax (`SALES` / `CONVERSION_VALUE`) | Zero active Display (`DISPLAY`) or Demand Gen (`DEMAND_GEN`) templates despite `IMPLEMENTED_IN_SOURCE` capability status | Keep Search/PMax mappings intact; add Display remarketing & Demand Gen visual showcase templates using only registry-supported objectives and performance goals |
| **RSA Headlines (`<= 30` chars)** | 13 templates have 3 headlines; 10 have 4 headlines | Repetitive phrasing (`"Explore ..."`, `"View ... Details"`); weak mix of search-intent, benefit, trust, and CTA hooks; PMax only has 4 headlines & 1 long headline | Upgrade all 23 active templates to **6–8 distinct headlines (`<= 30` chars)** covering Intent, Benefit, Trust/Clarity, CTA, Local/Audience qualifiers; give PMax **2–3 long headlines (`<= 90` chars)** + short `<= 15`-char headline |
| **RSA Descriptions (`<= 90` chars)** | All 29 templates have only 2 descriptions | Robotic boilerplate (`"Visit the website to..."`); misses pain-point, process clarity, and explicit call-to-action descriptions | Upgrade all active templates to **3–4 distinct descriptions (`<= 90` chars)** |
| **Keyword Clusters & Match Guidance** | 6 active templates share identical placeholder triplet (`[confirmed offering]...`); 12 lack negative keywords | Cannot launch Search directly without researching obvious intent modifiers and exclusions | Replace cookie-cutter keywords with vertical-specific high-intent search clusters + suggested match type (`PHRASE` / `EXACT`) and add tailored **negative keyword starter lists** across all 23 active templates |
| **Extensions & PMax Search Themes** | No sitelink or callout starter copy | Advertisers miss major Ad Rank / CTR levers on Google Search & PMax | Add optional `googleAssetsStarter` (`sitelinks`, `callouts`) and stronger `searchThemes` on PMax |
| **Bidding & Budget Starter** | Omitted from template metadata | Advertisers don't know whether to start with `Maximize Clicks` vs `Maximize Conversions`, or minimum sensible daily budget | Add safe, currency-aware `budgetAndBiddingStarter` guidance (`recommendedGoogleBidding`, `recommendedMetaBidStrategy`, `dailyBudgetNote` for INR/USD/etc. with no hardcoded currency assumptions) |

---

### 2. Meta Ads Readiness Audit

| Check | Current State | Gap / Issue Found | Fix Plan |
|---|---|---|---|
| **Objective ↔ Optimization ↔ Destination** | `resolveMetaTemplateCapability` maps 5 live Single-Image combos (`WEBSITE` & `INSTANT_FORM`); `searchPlaybook` literals still hold stale `"Preview only..."` limitation text | Developer/source confusion; UI guidance needs clear distinction between Meta Website Conversion (Pixel required), Instant Form (Page + `ADVERTISE` + lead access), and Traffic (`LANDING_PAGE_VIEWS`) | Align `searchPlaybook` Meta metadata to exact live destination specs (`WEBSITE` vs `INSTANT_FORM`) without breaking `resolveMetaTemplateCapability` |
| **Meta Primary Text & Headlines** | Single 1-sentence textbook blurb (`84–123` chars), 1 generic headline (`"Explore the product"`) | Lacks hook-story-CTA structure; no short-form primary text for above-the-fold truncation (`~125` chars) alongside detailed option | Upgrade every `metaPrimaryText`, `metaHeadline`, `metaDescription`, and CTA (`SHOP_NOW`, `GET_QUOTE`, `SIGN_UP`, `LEARN_MORE`); add `metaCopyVariants` (`shortHook`, `detailedCopy`) in playbook metadata |
| **Aspect Ratios & Placements** | `creative.aspectRatio` defaults to `4:5`; `buildMetaCreativeFormats` notes Reels/Stories `9:16` only on preview-only Video | Advertisers lack clear creative production checklist across **1:1** (Feed/Carousel/Marketplace), **4:5** (Feed portrait), and **9:16** (Stories/Reels) | Add explicit `aspectRatioBriefs` (`1:1`, `4:5`, `9:16`, plus Google `1.91:1`) to playbook `creativePlan` / launch guidance |

---

### 3. Template-by-Template Assessment (Existing 29 Templates)

| # | Template ID | Vertical / Objective | Demo-Like Issues Identified | Planned Upgrade |
|---|---|---|---|---|
| 1 | `apparel-new-collection-launch` | Apparel / `SALES` | Only 4 HL, 2 DESC, 0 negatives, dry Meta blurb | 7 RSA HL, 3 DESC, apparel negative starters, stronger hook/CTA, sitelinks/callouts |
| 2 | `apparel-category-sales-performance-max` | Apparel / `SALES` (PMax) | 4 HL, 1 long HL, 2 DESC, zero extensions guidance | 8 HL (with `<=15` short HL), 3 long HL, 4 DESC, PMax asset-group & Merchant Center clarify |
| 3 | `apparel-product-discovery` | Apparel / `WEBSITE_TRAFFIC` | 4 HL, 2 DESC, 0 negatives | 6 HL, 3 DESC, style-research keywords + negatives, Feed/Reels briefs |
| 4 | `apparel-local-styling-enquiries` | Apparel / `LEADS` | 4 HL, 2 DESC, 0 negatives | 6 HL, 3 DESC, local boutique/fit queries + online-brand negatives, Instant Form cues |
| 5 | `ecommerce-sales-search` | E-commerce / `SALES` | 3 generic HL, 2 DESC, 0 negatives, stale Meta limitation note | 7 HL, 3 DESC, buyer-intent keywords + negative starters (`free`, `used`, `wholesale`), sitelinks |
| 6 | `ecommerce-website-traffic` | E-commerce / `WEBSITE_TRAFFIC` | 3 HL, 2 DESC, 0 negatives, stale Meta limitation note | 6 HL, 3 DESC, collection-discovery queries + negatives |
| 7 | `local-services-leads` | Local Services / `LEADS` | 3 HL, 2 DESC, 0 negatives (`DIY`/`jobs` missing!) | 7 HL, 3 DESC, urgent/local-service intent clusters + `DIY`/`jobs`/`training` negatives |
| 8 | `education-course-leads` | Education / `LEADS` | 3 HL, 2 DESC, 0 negatives (`free pdf`/`youtube` missing!) | 7 HL, 3 DESC, curriculum/fees/batch intent + `free pdf`/`crack`/`jobs` negatives |
| 9 | `real-estate-leads` | Real Estate / `LEADS` | 3 HL, 2 DESC, 0 negatives, missing Special Ad Category reminder in card checklist | 7 HL, 3 DESC, project/site-visit queries + `rent`/`jobs`/`images` negatives, RERA/housing notice |
| 10 | `saas-demo-leads` | SaaS / `LEADS` | 3 HL, 2 DESC, 0 negatives (`open source`/`free` missing!) | 7 HL, 3 DESC, B2B comparison/pricing/demo queries + `crack`/`tutorial`/`internship` negatives |
| 11 | `hospitality-booking-leads` | Hospitality / `LEADS` | 3 HL, 2 DESC, 0 negatives | 7 HL, 3 DESC, direct-booking/availability intent + `jobs`/`aggregator`/`reviews only` negatives |
| 12 | `general-website-traffic` | General Fallback / `WEBSITE_TRAFFIC` | 3 HL, 2 DESC, cookie-cutter `[confirmed offering]` keywords, 0 negatives | 6 HL, 3 DESC, clearer editable fallback anchors + starter negative checklist |
| 13–18 | `general-*` (6 legacy `DEPRECATED`) | General | Kept deprecated for legacy draft compatibility; no new recommendations | Keep IDs & schema untouched; gently sharpen copy so restored legacy drafts are usable |
| 19 | `apparel-first-time-customer-acquisition` | Apparel / `SALES` | 3 HL, cookie-cutter keywords, 0 negatives | 7 HL, 3 DESC, non-brand acquisition keyword clusters + brand/job negatives |
| 20 | `local-service-consultation-requests` | Local Services / `LEADS` | 3 HL, cookie-cutter keywords, 0 negatives | 6 HL, 3 DESC, inspection/assessment/quote clusters + `DIY`/`salary` negatives |
| 21 | `education-course-discovery` | Education / `WEBSITE_TRAFFIC` | 3 HL, cookie-cutter keywords, 0 negatives | 6 HL, 3 DESC, syllabus/curriculum discovery queries + `free`/`torrent` negatives |
| 22 | `saas-free-trial-signups` | SaaS / `LEADS` | 3 HL, cookie-cutter keywords, 0 negatives, wrong Meta CTA `GET_QUOTE` (`Sign up` fits trial!) | 7 HL, 3 DESC, trial/pricing/alternative queries + `crack`/`free forever` negatives, CTA `SIGN_UP` |
| 23 | `hospitality-venue-discovery` | Hospitality / `WEBSITE_TRAFFIC` | 3 HL, cookie-cutter keywords, 0 negatives | 6 HL, 3 DESC, menu/location/events discovery + `jobs`/`ownership` negatives |
| 24 | `local-service-area-lead-generation` | Local Services / `LEADS` | 4 HL, 2 DESC, only 3 negatives | 7 HL, 3 DESC, multi-suburb emergency/booking queries + expanded negative list |
| 25 | `education-programme-lead-generation` | Education / `LEADS` | 4 HL, 2 DESC, only 3 negatives | 7 HL, 3 DESC, intake/prospectus/eligibility queries + expanded negative list |
| 26 | `real-estate-project-discovery` | Real Estate / `WEBSITE_TRAFFIC` | 4 HL, 2 DESC, only 3 negatives | 6 HL, 3 DESC, floor-plan/brochure/location queries + `pg`/`hostel`/`jobs` negatives |
| 27 | `real-estate-site-visit-requests` | Real Estate / `LEADS` | 4 HL, 2 DESC, only 3 negatives | 7 HL, 3 DESC, weekend-visit/booking queries + expanded negative list |
| 28 | `saas-workflow-demand-capture` | SaaS / `WEBSITE_TRAFFIC` | 4 HL, 2 DESC, only 3 negatives | 6 HL, 3 DESC, workflow/alternative/guide queries + `login`/`status` negatives |
| 29 | `hospitality-experience-promotion` | Hospitality / `SALES` | 3 HL, cookie-cutter keywords, 0 negatives | 7 HL, 3 DESC, ticket/experience/reserve clusters + `jobs`/`videos` negatives |

---

### 4. New High-Value Templates to Add (Underserved Verticals & Campaign Types)

1. **`healthcare-clinic-appointments`** (`HEALTHCARE`, `LEADS`, Google Search + Meta Website/Instant Form guidance)
   - Dedicated to dental clinics, physiotherapy/specialist clinics, and diagnostic centres needing patient appointment/consultation enquiries while enforcing healthcare policy safeguards (no personal-health targeting or condition-assuming `"you"` copy).
2. **`beauty-fitness-local-bookings`** (`BEAUTY_FITNESS`, `LEADS`, Google Search + Meta Instant Form)
   - Dedicated to salons, spas, gyms, yoga/Pilates studios seeking trial sessions, memberships, and local appointment bookings.
3. **`hospitality-restaurant-store-visits`** (`HOSPITALITY`, `FOOD_AND_BEVERAGE`, `WEBSITE_TRAFFIC`, Google Search + Meta Website Traffic)
   - Tailored to restaurants, cafes, and dining venues driving menu discovery, directions, and table/order page visits (explicitly flagging storefront location radius & hours setup).
4. **`ecommerce-display-remarketing`** (`ECOMMERCE_GENERAL`, `SALES`, **Google Display `DISPLAY`** + **Meta `SALES / OFFSITE_CONVERSIONS / WEBSITE`**)
   - Practical multi-format creative remarketing/recovery starter for cart abandoners & category browsers, surfacing 1:1 / 1.91:1 / 4:5 / 9:16 specs and explicit Audience/Pixel/Catalog caveats (note: Meta Catalog DPA requires separate opt-in setup).
5. **`apparel-demand-gen-lookbook`** (`APPAREL_FASHION`, `WEBSITE_TRAFFIC` or `SALES`, **Google Demand Gen `DEMAND_GEN`** + **Meta `WEBSITE_TRAFFIC / LANDING_PAGE_VIEWS / WEBSITE`**)
   - Visual discovery template built specifically for YouTube, Discover, Gmail, and Meta Feeds/Reels creative storytelling with 1:1, 4:5, and 9:16 specs.
