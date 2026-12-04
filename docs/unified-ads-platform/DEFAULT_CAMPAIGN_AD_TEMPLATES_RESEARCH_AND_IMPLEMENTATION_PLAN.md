# AdSyntra — Default Campaign & Ad Templates

## Product direction, research and implementation plan

**Prepared:** 4 December 2026  
**Implementation branch:** `feature/default-campaign-template-catalog`  
**Current status:** Phases 1–3 and responsive follow-up implemented; builder application and runtime readiness remain  
**Platforms:** Google Ads and Meta Ads  
**Product direction:** industry-specific campaign playbooks, not generic ad-copy presets

## 1. Product objective

The original starter templates were too generic: several entries mainly changed industry words in otherwise similar ad copy. That does not provide enough value to a business owner or marketer.

The revised product is a **campaign playbook library**. Each playbook should help the user decide how to approach one specific business situation before opening the existing campaign builder.

A useful playbook explains:
- The exact business scenario it is designed for and who it is best suited to.
- The customer's journey and distinct intent segments.
- Example searches and message angles for those segments.
- The landing-page content and conversion setup needed.
- What quality signals to monitor, not just clicks.
- Creative angles and practical experiments.
- Common mistakes, unsupported claims and policy considerations.
- Separate Google Ads and Meta Ads recipes, each with its own readiness status.

The catalog is curated guidance, not a performance guarantee, campaign download or replacement for the campaign builder.

## 2. Existing project foundations

The current Campaign Creation flow already contains:
- Shared AdSyntra business objectives: `SALES`, `LEADS`, `WEBSITE_TRAFFIC`, `AWARENESS`, `ENGAGEMENT`, `APP_PROMOTION`.
- Separate Google Ads and Meta Ads provider configuration.
- A frontend creative capability registry for format-specific copy/media requirements.
- A backend Campaign Capability Registry for campaign type, provider hierarchy, prerequisites and source implementation status.
- Existing account-specific lookups and provider execution/validation services.

Keep these responsibilities separate. The playbook catalog references existing capability IDs; it must not copy or replace the capability registries.

## 3. Product flow

1. Select industry/business type.
2. Select business outcome.
3. Select Google Ads, Meta Ads or both.
4. Browse specific campaign playbooks.
5. Preview the full plan: intent segments, example searches, landing page, measurement, creative angles, tests, and provider-specific recipe.
6. In the next implementation phase, apply approved fields to the existing Campaign Creation wizard.
7. Complete account-specific fields, validate and review.
8. Create only after the user explicitly confirms.

“Both” means one shared business brief with independent provider recipes. It does not mean identical settings are sent to both platforms.

## 4. Revised curated playbook set

The first six playbooks now solve narrower, more practical scenarios:

| Industry | Playbook | Business outcome | Practical distinction |
|---|---|---|---|
| E-commerce | Capture shoppers ready to buy | Sales | Separates category, specific product/model and brand search intent; focuses on product pages and purchase quality |
| E-commerce | Introduce a new collection | Website traffic | Focuses on discovery and collection exploration, not immediate high-intent purchase |
| Local services | Turn local service searches into quote requests | Leads | Splits service + location, quote intent and specific service needs |
| Education | Generate enquiries for one course or intake | Leads | Separates course, admission/eligibility and curriculum comparison intent |
| Real estate | Turn project searches into property visits | Leads | Separates project-name, property/locality and visit-information intent; includes housing-ad restrictions |
| SaaS | Attract demo requests for one workflow | Leads | Separates category, workflow-problem and product/demo intent; emphasizes qualified pipeline over raw form volume |

The catalog is intentionally small and reviewed. It should expand based on actual use cases, not by generating every industry × objective combination.

## 5. Playbook data contract

The versioned static catalog includes:
- Industry, shared business objective, name, description and tags.
- `playbook.bestFor` and `playbook.businessScenario`.
- Customer journey.
- Intent segments with purpose, example searches and message angles.
- Landing-page checklist.
- Primary conversion and quality signals.
- Creative angles, experiments and avoid/caution guidance.
- Separate provider recipes referencing existing backend campaign capability and frontend creative capability IDs.
- Explicit user inputs, account-owned resources and warnings.

These fields provide planning value even before an adapter is available. They are not automatically mapped into provider API payloads.

## 6. Provider-specific design and current caveats

- Google Search references `googleAds.search` and the existing responsive search creative capability. The source workflow is marked `IMPLEMENTED_IN_SOURCE`; this does not guarantee live account eligibility or campaign success.
- Meta recipes reference `metaAds.campaign` and the existing single-image creative capability. Campaign creation remains `PARTIAL` in the source registry. The UI must label Meta as partial/review-only and must not imply that a live Meta campaign can be launched.
- The selected provider filter controls which recipes are shown. A combined selection shows separate recipes and preserves each provider's readiness.
- The backend Campaign Capability Registry remains authoritative for create readiness. The frontend creative registry remains authoritative for media and text requirements.
- Do not change Google Ads or Meta Graph API versions as part of this feature.

## 7. Safety and user-owned inputs

Do not store or prefill:
- Numeric budget amounts, assumed currency or campaign schedules.
- Account/customer IDs, Meta Page IDs, Pixel/Dataset IDs or conversion action IDs.
- Location IDs, audience IDs, saved audiences or other account-owned resources.
- Invented business names, offers, discounts, prices, claims, guarantees, ratings, certifications or performance promises.
- A default activation state that publishes or activates provider resources.

Use placeholders such as `[Business Name]`, `[City]`, `[Product]`, `[Course Name]` and `[Verified Benefit]`. The user must supply and verify business facts and select account-owned resources. Intent segments and example searches are guidance, not hard-coded audience targeting.

## 8. Implementation status (4 December 2026)

### Phase 1 — catalog and types: implemented
- Added strongly typed campaign template and playbook contracts.
- Replaced generic preset content with six distinct industry playbooks.
- Added customer-intent segments, landing-page guidance, measurement ideas, quality signals, creative angles, experiments and caution notes.
- Kept Google and Meta recipes independent and tied them to existing capability IDs.
- Bumped catalog version to `2.0.0`.

### Phase 2 — industry and goal selection: implemented
- Industry selection comes before business goal.
- “Start from scratch” remains available.

### Phase 3 — platform selection, gallery and preview: implemented
- Added a more visual selection experience with a campaign-playbook hero, progress bar, revisitable completed steps, selected/hover states and responsive option cards.
- Added live gallery search across playbook names, descriptions, tags and intent segments, plus A–Z sorting and a no-results state.
- Reworked the preview into four interactive tabs: Overview, Customer intent, Ad strategy and Launch checklist.
- Kept the existing provider-readiness warnings and planning-only boundary visible.
- Added Google Ads, Meta Ads and Both selection.
- Added strategy-led playbook cards with the scenario, best-fit summary and planning detail counts.
- Added a full preview with intent segments, example searches, landing-page checklist, conversion and quality signals, creative angles, test ideas, provider recipes and required inputs.
- Meta partial status is surfaced in the flow and preview.

### Phase 3.5 — responsive layout follow-up: implemented
- Switched industry, goal, provider and gallery grids to container-width rules so the dashboard sidebar and page gutters are included in layout decisions.
- Kept provider cards in one or two columns until the available content width can comfortably support three.
- Reflowed the hero, wizard headings, gallery controls and card footers based on the campaign page's actual content width.
- Tightened the playbook preview dialog on small screens and prevented horizontal overflow in its content.
- Added `min-width: 0` to the dashboard main content flex child so nested layouts can shrink correctly.
- Source-level responsive rules are updated; real-device/browser walkthrough and lint/build verification remain part of Phase 6.

### Remaining phases
- **Phase 4 — Apply-to-builder adapter:** map only approved fields into existing wizard state; preserve user edits and ask before overwriting.
- **Phase 5 — Runtime readiness:** resolve playbook recipes against live backend capability response and selected account resources; gate unsupported, partial and account-ineligible combinations.
- **Phase 6 — Regression and product readiness:** frontend lint, typecheck, build, browser walkthrough, existing manual campaign flow regression, filtering/preview/apply checks, and provider validate-only tests.

**Verification note:** The current changes have been committed to the feature branch through GitHub. Local lint, typecheck, build and browser walkthrough have not been run in this environment. Do not report the feature as provider-verified or production-ready.

## 9. Future expansion criteria

Add a new playbook only when it contains a meaningfully different business scenario and can answer:
1. What specific customer need or intent does it solve?
2. How should the campaign be segmented?
3. What should the destination page contain?
4. What is the primary business conversion?
5. How will lead or sales quality be judged?
6. What provider capabilities and policy limits apply?

Avoid creating superficial variants that only rename headlines or swap industry placeholders.

## 10. Official provider references

- Google Ads campaigns overview: https://developers.google.com/google-ads/api/docs/campaigns/overview
- Google Ads create campaigns: https://developers.google.com/google-ads/api/docs/campaigns/create-campaigns
- Google Ads Search campaign setup: https://developers.google.com/google-ads/api/docs/campaigns/search-campaigns/getting-started
- Google Responsive Search Ads: https://developers.google.com/google-ads/api/docs/ads/creating-responsive-search-ads
- Meta Marketing API Campaign reference: https://developers.facebook.com/docs/marketing-api/reference/adcampaigngroup/
- Meta Ad Set destination type: https://developers.facebook.com/docs/marketing-api/adset/destination_type/
- Meta Marketing API reference: https://developers.facebook.com/docs/marketing-api/reference/

Re-check provider docs, account eligibility and repository capability registry before enabling a recipe.

## 11. Branch and implementation boundaries

- Work only on `feature/default-campaign-template-catalog`, created from latest `main`.
- Do not add a second campaign execution path; reuse the existing wizard and validators.
- Do not create a backend route or database for the static curated catalog.
- Do not push or merge to `main`, or create a PR, unless explicitly requested.
