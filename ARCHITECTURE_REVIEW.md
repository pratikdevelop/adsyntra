# Default template creation to campaign flow

**Phase 1 review · Revised with business and marketing review · Awaiting approval · Baseline `bf9e295`**

> **Revision note.** The engineering review below is kept as written. This revision adds a business and marketing review of the 14 built-in starters (new sections marked **[NEW]**), two additions to the existing findings table, one extra acceptance check, and a phased roadmap. **The approval boundary has not changed:** Phase 2 is still only the shared template initialization change. Everything marked [NEW] is a proposal that needs its own approval.

## Decision requested

**Resolve the selected template once and use that same result to initialize both campaign fields and advertising platforms.** Today a Google-only Performance Max template can open with Google and Meta selected. If only Meta is connected, the builder can select Meta alone. The user then has to diagnose why the wizard asks for settings from a platform the template never offered.

I reproduced **6 incorrect defaults in 56 combinations** of the 14 built-in templates and four account states. This is the highest priority because platform selection determines the wizard steps, validation requirements and provider branches of the campaign request. The proposed change is confined to the frontend. It preserves explicit user choices and the existing API checks.

I interpreted “default template” as a built-in starter in the active `api/` catalog. Developers define these starters in TypeScript. The picker personalizes an instance of a starter for a campaign. I found no template authoring endpoint in the mounted template router.

**[NEW] Business view of the priorities.** Fixing platform selection makes the flow *correct*. It does not make the templates *effective*. A beginner who opens a starter today gets a correct hierarchy but generic copy, no Search keywords, no measurement check, and A/B “tests” that are not real tests (see the marketing review). I recommend approving Phase 2 as scoped, then taking the **trust and correctness quick wins** (Phase 3 in the roadmap) before any catalog expansion. A template that leaves a literal `[Brand Name]` in an ad, or that cannot deliver because it has no keywords, damages trust faster than a missing template does.

## How the flow works today

| Stage | Current behavior | Source |
| --- | --- | --- |
| Define defaults | `template()` fills copy and creative defaults, then builds Google ad groups, Performance Max asset groups or Meta ad sets with stable IDs. Campaign budgets, account IDs and schedules stay outside the catalog. | [Catalog](api/src/campaign-templates/campaign-template.catalog.ts#L382), [starter definitions](api/src/campaign-templates/campaign-template.catalog.ts#L519) |
| Find a starter | Campaigns → Start → Browse templates loads saved business details when available. A user can supply details manually. The authenticated Next.js proxy forwards the search to Express. Catalog v1.3.0 validates the hierarchy, detects industry by keyword, filters and ranks starters. | [Start](frontend/src/app/dashboard/campaigns/start/page.tsx#L22), [picker](frontend/src/app/dashboard/campaigns/template-picker/page.tsx#L725), [proxy](frontend/src/app/api/campaign-templates/route.ts#L13), [route](api/src/routes/campaign-templates.routes.ts#L23), [search](api/src/campaign-templates/campaign-template.service.ts#L408) |
| Personalize and transfer | Campaign overrides and profile facts fill supported placeholders. Unknown claims stay editable. The picker stores a v1 hierarchy, creative summaries, personalization and string parameters in tab-local session storage. Navigation carries only `fromTemplate`, `templateId` and `templateHandoffId`. | [Personalization](frontend/src/features/campaign-template-picker/campaign-template-personalization.ts#L33), [handoff writer](frontend/src/app/dashboard/campaigns/template-picker/page.tsx#L899) |
| Initialize the builder | One effect restores the handoff into a local parameter collection, prefills fields and clears campaign-specific inputs. Another fetches account connections and determines selected platforms from the original URL. | [Restore](frontend/src/app/dashboard/campaigns/new/page.tsx#L4938), [connection selection](frontend/src/app/dashboard/campaigns/new/page.tsx#L5224) |
| Prepare and submit | The builder validates the form and builds the execution request from the selected platforms and shared provider editors. It attaches per-provider template drafts as extra configuration. Read-only preflight and campaign submission use the prepared JSON. The API defaults to validation only and requires confirmation for live creation. | [Prepare](frontend/src/app/dashboard/campaigns/new/page.tsx#L7968), [drafts and preflight](frontend/src/app/dashboard/campaigns/new/page.tsx#L9036), [request](frontend/src/app/dashboard/campaigns/new/page.tsx#L10603), [preflight route](api/src/routes/campaign-capabilities.routes.ts#L41), [API validation](api/src/services/campaign-validation.service.ts#L121) |

## Primary finding — the builder loses the template’s platform list

The [picker writes `providers`](frontend/src/app/dashboard/campaigns/template-picker/page.tsx#L904) into `builderParams`. The [merge helper](frontend/src/features/campaign-template-picker/campaign-template-handoff.ts#L7) restores it into a local `URLSearchParams` object and preserves explicit URL overrides. The [connection effect](frontend/src/app/dashboard/campaigns/new/page.tsx#L5228) creates a fresh object from `window.location.search`. A normal short link omits `providers`, so this effect selects every connected provider with a selected account. Waiting longer for the handoff cannot fix the split between the two reads.

### Reproduction and expected outcome

Open **Start with a template**, enter a business description and choose **Grow sales with Performance Max**. Inspect **Choose where to advertise** before editing anything. Repeat with the account combinations below. “Available” means connected with a selected account. Provider readiness still requires separate checks.

| Starter | Available | Current default | Proposed default |
| --- | --- | --- | --- |
| `general-performance-max-sales` | Both | Both | Google only |
| Same | Meta only | Meta | None, explain Google is required for the template |
| `general-engagement` or `general-app-promotion` | Both | Both | Meta only |
| Either Meta-only starter | Google only | Google | None, explain Meta is required for the template |
| `local-services-leads` | Both | Both | Both |
| Any starter | Neither | None | None, offer account setup |

The first four rows represent the six mismatches. I replayed the existing selection code in memory using the catalog, the actual merge helper, short URLs and simulated account records. The comparison used the intersection of advertised and available providers. These are deterministic cases, not an estimate of production frequency. No campaign was submitted. The issue affects default selection and does not establish that an ad went live.

**[NEW] Business note on the “None” outcomes.** The empty-selection rows are correct, but they are a dead end for a beginner who has only one platform connected. The explanation should name the *outcome the user loses*, not only the missing platform (for example, “Performance Max runs only on Google. Connect Google Ads, or choose a Meta-ready template such as *Generate service enquiries*”). Offer one-click alternatives from the catalog that match the connected platform. This costs little and keeps the user inside the funnel.

## Other findings outside this proposal

| Priority | Evidence and impact |
| --- | --- |
| High | **Manual copy can disappear.** The [draft effect](frontend/src/app/dashboard/campaigns/new/page.tsx#L3179) replaces the whole map whenever generated copy changes. In an isolated replay with `local-services-leads`, generating a headline for ad B restored ad A’s manually edited headline to the seed. [Generation clears the array](frontend/src/app/dashboard/campaigns/new/page.tsx#L12198) even before brief validation. The shared execution fields and [per-ad drafts](frontend/src/app/dashboard/campaigns/new/page.tsx#L17891) also have different roles. A draft edit alone does not update the provider editor. |
| **High [NEW]** | **Unresolved placeholders have no pre-submit guard, and many have no source.** The catalog uses bracket tokens such as `[Project Name]`, `[Institute]`, `[Course Name]`, `[Product Category]`, `[Product Type]`, `[Offer Name]`, `[subject or course]` and `[verified workflow or use case]`. [Personalization](frontend/src/features/campaign-template-picker/campaign-template-personalization.ts#L33) has no replacement rule for any of these, and the picker has no input field for them. They appear in the education, real-estate, e-commerce, SaaS and general-sales starters. I searched the frontend and API validators for a check that blocks leftover `[...]` tokens and found none (I did not run a browser test, so confirm in the builder). If none exists, a user can reach preview or submission with literal bracket text in an ad. Also, a substituted value can exceed provider limits: Google Search headlines are limited to 30 characters, and `Enquire About [Location]` becomes too long for a location like “Jabalpur, Madhya Pradesh”. I did not trace whether the builder re-checks length after substitution. |
| Medium | **Recovery is limited.** The [picker removes prior handoffs before writing](frontend/src/app/dashboard/campaigns/template-picker/page.tsx#L940). A storage write failure or a return to an older short link can leave no matching record. [Save draft](frontend/src/app/dashboard/campaigns/new/page.tsx#L10621) records provider summaries without the full hierarchy or per-ad edits. A refresh can restore the initial template, but it cannot reconstruct subsequent edits from that summary. |
| Medium | **Search cost grows with the full catalog.** Every search validates all hierarchies before filtering. A single invalid entry can break unrelated searches. Locally serialized success responses were 338,953 bytes for all 14 starters and 185,718 bytes for eight local-service/general results, before compression. The [250 ms debounce](frontend/src/app/dashboard/campaigns/template-picker/page.tsx#L799) reduces calls but each result still includes complete hierarchies. These sizes measure payload volume only. **[NEW]** A cheap fix: validate the catalog once at startup and in CI instead of on every request, and return a summary list to the picker, loading the full hierarchy only for the selected template. This matters for mobile and slower connections, which are common among small-business owners. |
| Medium | **Catalog contracts have drifted.** [Performance Max](api/src/campaign-templates/campaign-template.catalog.ts#L677) supplies `CONVERSION_VALUE`, which both top-level starter types omit ([API](api/src/campaign-templates/campaign-template.types.ts#L329), [frontend](frontend/src/features/campaign-template-picker/campaign-template-picker.types.ts#L330)). The existing negative test also fails before it can assert the intended provider error. See verification below. **[NEW]** The same drift shows up as dead data: `general-engagement` and `general-app-promotion` are Meta-only but still carry `googleCampaignType` (`DEMAND_GEN`, `APP`) and a Google performance goal, and the Google-only Performance Max starter still carries a Meta optimization goal. These values never reach a hierarchy, but they invite future bugs and confuse anyone reading the catalog. |

## [NEW] Business and marketing review of the starter catalog

I reviewed the 14 starters as a growth marketer would when judging whether a first-time advertiser, typically a small business in India (the project’s industry keywords include coaching, tuition, plots and brokers), can launch something that has a fair chance of working. I read the catalog, service and personalization code. I replayed the industry-detection rules on sample businesses, but I ran no live campaign and have no performance data. Items below are recommendations, not measured results.

### Summary

| # | Priority | Area | Finding |
| --- | --- | --- | --- |
| M1 | High | Test design | “Alternative” ads, ad groups and ad sets are not real experiments. |
| M2 | High | Search readiness | Search starters ship with no keywords or negative keywords. |
| M3 | High | Measurement | Conversion goals are set without any tracking-readiness check. |
| M4 | Medium-High | Copy quality | Copy is policy-safe but generic, shallow and weak on calls to action. |
| M5 | Medium | Catalog fit | Coverage misses the channels and industries small businesses use most. |
| M6 | Medium | Matching | Industry detection misclassifies realistic descriptions, and ranking ignores the user’s goal and accounts. |
| M7 | Medium | Compliance | Real-estate and other sensitive categories carry no policy guidance. |
| M8 | Medium | Budget guidance | The user gets no help sizing a first budget. |
| M9 | Medium | Learning loop | Nothing measures which templates lead to launched, successful campaigns. |
| M10 | Low-Medium | Localization | English-only copy, no INR or WhatsApp-style outcomes. |

### M1 — The A/B structure tests nothing (High)

- **Evidence.** In the catalog, the “alternative” Google ad uses the *same* headlines and descriptions as the primary ad, only reversed. The “Alternative messaging” ad group and the “Alternative creative test” Meta ad set are built by the same function with identical targeting suggestions and the same creative brief.
- **Why it matters.**
  - A test needs one deliberate difference (the *angle*: benefit, offer, proof, urgency). Reordering the same words produces no learning.
  - On Meta, two ad sets with the same audience compete against each other in the same auction and split a small budget, which slows learning for both. Small advertisers are the most hurt because they have the least budget to waste.
  - On Google Search, two ad groups with the same intent and no distinct keyword themes can cannibalize each other.
- **Recommendation.**
  - Meta: default to **one ad set with three ads that each use a different angle**. Offer a second ad set only when the audiences or placements genuinely differ, and warn when the budget is too small to support it.
  - Google Search: default to **one ad group per keyword theme**, each with one responsive search ad carrying distinct angles. Do not create two groups that share a theme.
  - Add an `angle` field to each ad template (for example `BENEFIT`, `OFFER`, `PROOF`, `PROBLEM_SOLUTION`) and show it in the builder so the user knows what each variant is testing.

### M2 — Search starters have no keywords (High)

- **Evidence.** Eight of the 14 starters are Google Search. The template types carry no keyword fields, and the builder’s keyword and negative-keyword inputs reset to empty when a template loads.
- **Why it matters.** Keywords are the single biggest lever in Search. A user who accepts the “starter” and previews it still has to invent the most important input from nothing. Beginners commonly pick broad terms and waste budget.
- **Recommendation.** Add **recommendation-only** keyword themes per starter, following the existing `recommendationOnly` pattern used for targeting. Examples: intent phrases with `[Service] near me`-style patterns, grouped by theme, plus a default negative list per industry (jobs, free, DIY, course, reviews where inappropriate). The advertiser confirms or edits them. The catalog must not invent claims, so keep the suggestions generic and fill them from the user’s product or service input.

### M3 — Conversion goals without tracking checks (High)

- **Evidence.** Most starters set conversion-based goals (`CONVERSIONS`, `CONVERSION_VALUE`, `OFFSITE_CONVERSIONS`, `LEAD_GENERATION`). The dashboard has a conversions page and the API has capability preflight, but the template flow does not ask whether a conversion action, pixel or lead-form prerequisite exists before selecting a conversion goal.
- **Why it matters.** Automated bidding optimizes for the signal it receives. With no conversion tracking, a conversion-goal campaign has nothing to learn from and often spends without measurable results. Performance Max with `CONVERSION_VALUE` needs conversion values to be reported. Meta lead generation needs a lead form and a privacy policy link. Retail Performance Max usually needs a product feed.
- **Recommendation.** Add a **Readiness** panel in Step 1 of the builder, driven by data the app already has where possible:
  1. Website URL present and reachable.
  2. Conversion action or pixel present for the chosen goal.
  3. Meta lead-form prerequisites for lead-generation starters.
  4. Product feed or catalog present for retail starters.
  When something is missing, offer a clear fallback (for example “Start with *Clicks* until tracking is set up”) rather than a hard block, and explain the trade-off in plain language.

### M4 — Copy is safe but generic and shallow (Medium-High)

- **Evidence.** Search starters carry 3 headlines and 2 descriptions, which is the minimum the template validator requires. Responsive search ads accept up to 15 headlines and 4 descriptions, and more distinct assets generally give the system more to test. Many defaults rely on weak verbs (“Explore”, “Learn more”, “Discover”). Objective fallback copy such as “Find your next favourite” is used even for non-retail goals. Lead starters could use direct calls to action (“Request a quote”, “Book a visit”) but default to “Explore” or “Learn more”.
- **Why it matters.** The conservative copy is a deliberate and good policy choice: it invents no prices, offers or claims. But generic copy tends to earn lower click-through rates, and the user receives little guidance on how to improve it.
- **Recommendation.**
  - Raise the seeded minimum to at least 8 distinct headlines and 3 descriptions per Search ad, grouped by angle (benefit, action, trust, location), with placeholders for anything that needs a verified fact.
  - Match the call to action to the objective: leads → request or book; sales → shop or order; traffic → see or read.
  - Add a character counter and a **post-substitution length check** (see the placeholder finding above).
  - Keep the rule that the template never invents a discount, guarantee, award or testimonial. Instead, show prompts such as “Add one verified proof point (years in business, number of customers) here”.

### M5 — Catalog coverage misses common small-business needs (Medium)

- **Evidence.** The 14 starters are mostly one of two shapes: Google Search plus Meta lead or traffic. Only one Performance Max starter exists, and I found no template-level support for calls, messaging, remarketing, local visits or a product catalog. `hospitality-booking-leads` treats restaurants and cafés as “booking enquiries”, which fits hotels better than restaurants that need orders, reservations or footfall.
- **Why it matters.** For many local businesses in India, the best outcome is a **phone call or a WhatsApp message**, not a form. Retargeting website visitors is usually the cheapest conversion source for a store. Health clinics, fitness studios, automotive businesses and B2B manufacturers have no matching industry and fall into “All businesses”.
- **Recommendation (catalog v2, prioritized).**
  1. **Calls and messages** for local services: Google call-focused Search and Meta click-to-message (including WhatsApp where provider support exists).
  2. **Retargeting** for e-commerce and services (needs the tracking readiness from M3).
  3. **Local visits and footfall** for restaurants, clinics and stores.
  4. **Catalog or Shopping** for e-commerce, building on the existing catalog dynamic-ads path noted in the verification checklist.
  5. New industries: healthcare, fitness and wellness, automotive, B2B and manufacturing.
  Add these as a few strong starters, not dozens. Fewer, better starters beat a large catalog of near-duplicates.

### M6 — Matching and ranking (Medium)

- **Evidence.** `detectBusinessIndustry` returns the first rule that matches, in a fixed order. I copied the six rules into a standalone script and ran sample descriptions:

| Sample description | Detected industry | Problem |
| --- | --- | --- |
| Dental clinic wanting more patient appointments | Local services | Reasonable |
| Home bakery and café that also sells cakes online | Hospitality | Misses the online-store side |
| Shopping app that compares prices on Android | E-commerce | Should be software or app promotion |
| B2B business coaching for startup founders | Education | “Coaching” is treated as schooling |
| Software agency building websites for local shops | E-commerce | “shops” matches before agency or software |
| Gym and fitness studio with monthly memberships | General | No fitness category |
| Industrial machinery parts sold to factories | General | No B2B or manufacturing category |
| Restaurant with online ordering and delivery | Hospitality | Reasonable, but lead-booking template is the wrong outcome |

- Ranking then sorts matching-industry templates first and everything else **alphabetically by name**, so the user’s goal, saved profile and connected accounts have no effect on order.
- **Why it matters.** The first screen is the user’s first impression of the product’s intelligence. A wrong first recommendation makes the whole feature feel unreliable, and the user cannot tell why it was chosen.
- **Recommendation.**
  - Replace first-match with a **scored** match (count weighted keyword hits per industry, require a margin, fall back to General or ask when the top two are close).
  - Score each starter on industry fit, objective fit (if the user chose a goal), and **connected platforms** (do not lead with a Meta-only starter for a Google-only user, which complements the primary finding).
  - Show a one-line “Why recommended” on each card (“Matches: online store · Goal: sales · Works with your connected Google Ads account”).
  - Use the saved business profile industry when present, and let the user correct the detected industry in one click.
  - Add a regression table of sample descriptions to the service tests so detection changes are visible in review.

### M7 — Compliance and policy guidance (Medium)

- **Evidence.** The builder can send Meta special ad categories, but no starter flags one. `real-estate-leads` does not hint at the housing category, and I found no starter-level policy notes for health, finance or education claims.
- **Why it matters.** Where a special ad category applies (it depends on the target country), omitting the declaration can lead to rejected ads or restricted accounts. Targeting options also change for those categories. For a beginner, an account restriction is far more damaging than a slow start.
- **Recommendation.** Add optional `policyNotes` to each starter and a recommendation-only `suggestedSpecialAdCategory` for real estate. Show it in the builder as “Confirm whether this applies to your target country”, never as an automatic selection. Add short, plain warnings for sensitive claims (health outcomes, income promises, before-and-after claims). The advertiser, not the template, makes the final call. I am not giving legal advice, so wording should be reviewed against current provider policies.

### M8 — No help sizing a first budget (Medium)

- **Evidence.** The catalog deliberately leaves budgets empty, which is correct because it must not invent them. The builder offers no planning aid either.
- **Why it matters.** Budget is the step where beginners stall or overspend. As a rough rule, automated optimization needs enough conversions to learn. Meta’s guidance has been around 50 optimization events per ad set per week, and a budget far below what the target cost per result implies will not reach that. Verify current provider guidance before showing any number.
- **Recommendation.** Add a **recommendation-only budget helper**: the user enters a target cost per lead or sale (or a rough business margin). The helper shows a suggested minimum daily budget range, in the user’s currency, and a plain warning when the budget is likely too small for the number of ad sets or ad groups selected. The helper only advises, and the user types the actual budget.

### M9 — No learning loop (Medium)

- **Evidence.** I found no template-level analytics or outcome tracking in the files I reviewed.
- **Why it matters.** Without data, ranking and copy cannot improve, and the team cannot tell whether a template helps or whether users abandon it at the platform-selection step (the very issue Phase 2 fixes).
- **Recommendation.** Record funnel events per template: viewed, selected, builder opened, platform deselected, validation passed, validation failed (with reason), submitted. Later, join campaign outcomes (cost per lead or sale) per template to drive ranking. Keep events free of personal data and respect existing consent and privacy-policy wording.

### M10 — Localization (Low-Medium)

- **Evidence.** All copy, tags and industry keywords are English only. Currency and phone or messaging outcomes are not part of any starter.
- **Recommendation.** Add language-aware copy sets (Hindi first, others later) as separate reviewed content, not machine output left unchecked. Show budgets in the account currency. Add WhatsApp or call outcomes with M5. Provide a transliteration-aware keyword note for Search, since many users search in Hinglish.

## One proposed change — shared template initialization

### Behavior to approve

1. **Resolve once per navigation.** Produce one typed result for a manual start, a legacy URL, a restored v1 session or an invalid handoff. Keep the current short URL and session format. Read storage after mount and pass the resolved result to both field initialization and platform selection.
2. **Default only to matching accounts.** For structured handoffs, derive the supported providers from the validated hierarchy. Use explicit URL providers first, then stored providers, then the hierarchy when the field is absent. Normalize, deduplicate and intersect with the hierarchy and available accounts. A present but invalid or disjoint list must never expand to all accounts. Ignore unknown entries when valid entries remain and explain any excluded choice.
3. **Keep the advertiser in control.** If a dual-platform template has only one available match, select it and identify the missing platform. If none match, leave selection empty, explain why and link to [account management](frontend/src/app/dashboard/campaigns/new/page.tsx#L13444) or Template Finder. Preserve the option to explicitly add a connected platform outside the template. Label it as manual setup and leave its provider-specific copy and settings at manual defaults. Shared campaign details remain available. **[NEW]** Where the explanation names a missing platform, also name the outcome the user loses and offer up to two catalog starters that fit the connected platform (see the business note under the reproduction table).
4. **Make failure visible at entry.** A missing, unreadable, mismatched or unsupported session currently sets an error [inside a panel gated by a restored creative prompt](frontend/src/app/dashboard/campaigns/new/page.tsx#L17269). Show the message in Campaign Basics regardless of prompt. Offer **Choose another template** and **Build from scratch**. Do not silently initialize a generic campaign from a broken short link.
5. **Preserve compatibility.** A direct legacy template URL without a handoff ID keeps explicit field overrides and its existing available-account default when `providers` is absent. A v1 session without `builderParams` derives providers from the hierarchy. Manual starts retain their existing defaults. No changes to catalog ranking, persistence, AI generation, provider permissions, capability checks, execution mode or live confirmation.

### Implementation sequence for Phase 2

| Order | Planned work | Completion check |
| --- | --- | --- |
| 1 | Add failing regression cases that start with the exact three-key picker URL, a stored v1 payload and simulated connection results. Include the single-platform starters and a dual-platform control. | Tests expose the current fallback to every available account. |
| 2 | Move the storage key, hierarchy checks and creative summary parsing into the handoff module. Accept a storage reader as an injected dependency, catch read and parse failures, verify version and template identity, and return the typed result. Keep existing string merge semantics. Share the key builder with the picker. | Reading a fixture never changes the browser URL or deletes session data. Invalid sessions return a recoverable error before setters run. |
| 3 | Extract a pure platform selection function. Distinguish missing restrictions from an explicitly empty or invalid list. Return selected, missing and unsupported providers in stable order. Use hierarchy membership to guard provider-specific prefill, including the flat copy defaults on single-provider templates. | Selection is always a subset of available template providers until the advertiser makes a choice. |
| 4 | In the builder, keep connection fetching independent. Apply defaults only after both inputs resolve, once per navigation. Track explicit platform changes separately. Ignore stale fetches and repeated initialization. On account refresh, remove unavailable selections without adding newly connected ones over an explicit choice. | Fast and slow connections, retries and repeated effects produce the same initial state. User edits survive a refresh of connection data. |
| 5 | Render recovery and missing-account messages next to the Step 1 platform cards. Reuse the existing platform controls and empty-selection guard. Invalidate prepared JSON and preflight results when platform selection changes. Ignore delayed preflight results for a superseded selection. | The displayed selection, prepared `platforms`, provider keys and preflight request agree. A failed restore cannot proceed until the user chooses a recovery path. |
| 6 | Run the regression matrix and update the verification checklist. Inspect mocked preflight and validation requests for each provider shape. | All acceptance checks below pass without a live provider mutation. |

### Proposed file structure

```text
frontend/
  package.json                                           edit   include new tests in the template suite
  src/
    features/
      campaign-template-picker/
        campaign-template-handoff.ts                     edit   storage key, reader, guards and typed result
        campaign-template-handoff.test.mjs               edit   short links, failures and legacy cases
      campaign-builder/
        template-platform-selection.ts                   new    selection rules and refresh behavior
        template-platform-selection.test.mjs             new    account matrix and explicit choices
    app/dashboard/campaigns/
      template-picker/page.tsx                           edit   reuse the shared storage key
      new/page.tsx                                       edit   consume resolved state and show recovery
docs/
  campaign-template-verification.md                      edit   record browser and request checks
```

Reuse the existing v1 payload and provider types. No API route, database migration, new dependency or URL expansion is required. The main trade-off is that a missing match now requires an explicit choice. That extra step prevents the builder from choosing a different advertising platform by accident.

### Acceptance and rollout

- **Selection matrix** — Replay all 14 starters against Google only, Meta only, both and neither. Expect zero mismatches across 56 combinations. Include disconnected accounts with saved IDs and connected accounts without selected IDs.
- **Compatibility and recovery** — Test missing optional v1 fields, URL overrides, duplicate and unknown providers, denied storage, corrupt JSON, wrong IDs, unknown versions, older links and manual starts. Verify that recovery works without a creative prompt.
- **Interaction** — Test both arrival orders for connections and handoff, a failed fetch followed by retry, explicit changes, and account removal. Verify that overrides, unresolved placeholders and recommendation-only targeting survive. Budgets, schedules and media must remain unset until supplied.
- **Request boundary** — In a browser with mocked responses, inspect the bodies for `/api/campaign-capabilities/preflight` and `/api/campaigns`. Confirm only selected branches appear, template drafts stay on matching branches, and validation uses `validateOnly: true` and `confirm: false`. Change platforms after preparation and confirm a new request must be prepared.
- **[NEW] Missing-account guidance** — For each “None” outcome in the table above, confirm the message names the missing platform and the lost outcome, and offers at most two alternative starters that match the connected platform.
- **Release** — Run the expanded frontend `npm run test:campaign-template-backlog` and lint the touched files. Compare the API catalog suite with the recorded baseline. Complete the relevant [manual checklist](docs/campaign-template-verification.md) before rollout. Ship the frontend changes together. If legacy links or manual selection regress, revert that change set. Existing v1 sessions remain readable.

## [NEW] Recommended roadmap beyond Phase 2

Phase 2 stays exactly as scoped above. The phases below are proposals, ordered by value for a first-time advertiser against effort and risk. Each needs separate approval.

| Phase | Theme | Contents | Why in this order |
| --- | --- | --- | --- |
| 2 | **Correct defaults** (approved scope) | Shared template initialization, recovery at entry, regression matrix. | Fixes the wrong-platform defaults and the silent-failure entry path. |
| 3 | **Trust and correctness quick wins** | Placeholder coverage and a pre-submit unresolved-token guard with post-substitution length checks. Fix the manual-copy reset. Remove dead provider fields from single-platform starters. Validate the catalog once, not per request, and return summary lists. Fix the existing failing API test. Add the industry-detection regression table. | Low risk, high trust value, mostly in code already under review. |
| 4 | **Template quality v2** | Angle-based copy and real A/B structure (M1, M4). Recommendation-only keyword themes and negatives (M2). Scored matching, account-aware ranking and “Why recommended” (M6). | Makes starters effective, not only correct. |
| 5 | **Readiness and guidance** | Tracking and prerequisite panel with fallback goals (M3). Budget helper (M8). Policy notes and special-category hint (M7). | Reduces failed launches and wasted spend. Needs product decisions on what the app can verify. |
| 6 | **Catalog expansion and learning loop** | Calls and messaging, retargeting, local visits, catalog or Shopping, new industries (M5). Funnel and outcome analytics (M9). Localization (M10). | Highest effort, and the analytics from this phase tell you which expansions are worth it. |

### Suggested success measures

| Measure | Why it matters | Target to agree |
| --- | --- | --- |
| Platform-selection mismatches across the 56-combination matrix | Direct check on Phase 2 | 0 |
| Campaigns reaching preview or submit with an unresolved `[token]` | Trust in generated copy | 0 |
| Template start → validation-passed rate | Shows whether starters are usable | Baseline first, then improve |
| Median time from template pick to first valid preview | Beginner friction | Baseline first, then reduce |
| Share of campaigns that use a template-suggested keyword theme or angle | Whether v2 content is adopted | Baseline first |
| Cost per lead or sale by template (after M9) | Whether a template actually works | Compare against the user’s own target |

## Phase 1 verification

Local runtime was Node.js 26.13.1 and npm 11.20.0. Tests used existing dependencies. No browser, database, production account, full build or live provider verification was performed.

| Check | Result |
| --- | --- |
| Frontend `npm run test:campaign-template-backlog` | Both files passed. Replaying the two files with `node --test --test-isolation=none` reported **11/11 tests passed**. They cover string merging and personalization, without the connection effect. |
| API `npm run test:campaign-templates` | The sandbox denied the `tsx` CLI’s IPC socket. Running the same file with `node --import tsx --test --test-isolation=none src/campaign-templates/campaign-template.service.test.ts` from `api/` produced **15/16 passed**. |
| Existing API failure | [The provider-omission fixture](api/src/campaign-templates/campaign-template.service.test.ts#L188) drops campaign name and description as well as Google configuration. [The validator](api/src/campaign-templates/campaign-template.service.ts#L282) calls `campaign.name.trim()` before the provider check. The valid catalog loop passes. This failure predates the proposed work. |
| Isolated code replays | Used the existing builder selection and draft initialization logic in memory with synthetic inputs. Confirmed the six selection mismatches and the unrelated ad-copy reset. Measured JSON size from the catalog service directly. |

### [NEW] Verification of the business and marketing review

| Check | Result |
| --- | --- |
| Catalog read-through | Read the catalog and service source for the 14 starters: alternative ads reuse reversed copy, alternative ad groups and ad sets share the same targeting builder, Search starters carry no keyword fields, and Meta-only and Google-only starters carry fields for the other provider. |
| Placeholder coverage | Listed every bracket token in the catalog and compared them with the replacement rules in the personalization module. The tokens named in the findings table have no rule. I found no leftover-token guard in the validators I searched. Not confirmed in a browser. |
| Industry detection | Copied the six keyword rules verbatim into a standalone script and ran eight sample descriptions (results in M6). This tests the rules only, not the full search route. |
| Not performed | No live campaign, no provider policy lookup, no performance data and no user research. Provider limits and guidance quoted above (headline length, asset counts, learning-phase events, special ad category scope) come from general platform knowledge and must be confirmed against current Google and Meta documentation before they drive product copy. The line anchors in the original sections were carried over unchanged and not re-verified in this revision. |

**Approval boundary** — This review is the only deliverable for Phase 1. Phase 2 is limited to the shared template initialization change above and requires explicit approval. The [NEW] proposals, including the roadmap phases, are not part of Phase 2 and each requires its own approval.