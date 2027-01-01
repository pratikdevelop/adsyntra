# AdSyntra Campaign Creation Experience — Implementation Plan

**Repository:** `pratikdevelop/adsyntra`  
**Working branch:** `feature/ai-campaign-setup`  
**Branch HEAD reviewed:** `88c865fa79deee65748f5a1399ffdcd6ffea08ae`  
**Open PR:** [#38 — Feature/ai campaign setup](https://github.com/pratikdevelop/adsyntra/pull/38) (base: `main`)  
**Scope:** Three campaign-entry flows and the shared Campaign Builder.  
**Status:** Planning only. No repository files, commits, branches, or PRs were changed by this review.

---

## 1. Product outcome

Make campaign creation understandable to a non-technical business owner while preserving the existing Google Ads / Meta Ads integrations, account-bound lookup rules, campaign capability gates, validation, provider DTOs, and explicit launch confirmation.

The user should be able to understand at every point:

1. Which campaign path they are continuing.
2. Which business and campaign details were brought forward.
3. Which values came from their Business Profile, AI draft, template, account lookup, or their own edits.
4. What has actually been added to the editable campaign draft versus what is only a recommendation.
5. What still needs their decision before a campaign can be created.

**Core product principle:** automatically fill safe, known information into an editable draft; never silently overwrite user edits or treat an AI recommendation as permission to publish a provider setting.

## 2. Current architecture and the three flows

All three entry paths intentionally converge on `frontend/src/app/dashboard/campaigns/new/page.tsx` (`CampaignEntry` → `CampaignBuilder`). Keep one shared builder; do not create three separate campaign forms.

### Flow A — Continue an AI campaign draft created during onboarding

**Current route:**

- Onboarding saves an AI campaign run and displays a read-only preview / optional provider preflight.
- Finishing onboarding routes to `/dashboard/campaigns/start`.
- The start page loads the latest saved draft from `/api/onboarding/runs/latest-ai-campaign-draft`.
- The resume action opens `/dashboard/campaigns/new?aiDraftRunId=<runId>`.
- `CampaignEntry` fetches the saved onboarding run and maps it through `campaignStartFromSavedAiDraft(...)` into a `CampaignStart` of kind `legacy` with `onboardingAiDraft: true`.
- Provider settings, draft statuses, account bindings, and only confirmed provider resource references are mapped into builder parameters.

**Important safeguards to retain:**

- Do not create a second AI run when the user continues an existing one.
- Preserve the run ID and per-provider draft/consumption statuses.
- Keep account/resource IDs account-bound and only trust confirmed values from the saved provider draft.
- Keep onboarding preview and provider preflight read-only; campaign creation remains a separate explicit action.
- If a provider is already completed or needs recovery, route to the existing completion/recovery experience rather than offering an unsafe duplicate create.

### Flow B — Template Picker

**Current route:**

- `/dashboard/campaigns/start` → `/dashboard/campaigns/template-picker`.
- Step 1 loads the saved Business Profile and saved Template Finder context. It gathers business name, description, website, and optional personalization (`productOrService`, `targetCustomer`, `differentiator`, `workflow`, `offer`, `locationOverride`).
- Step 2 browses and previews the template catalog, with objective/provider filters and a business-specific recommendation context.
- `openTemplate(...)` calls `prepareTemplateHandoff(...)`, saves the hierarchy, builder params, personalization, creative formats, and marketing playbook to `sessionStorage`, then navigates to `/dashboard/campaigns/new?fromTemplate=1&templateId=...&templateHandoffId=...`.
- `resolveCampaignTemplate(...)` validates/restores the handoff; `templatePrefill(...)` seeds the shared builder.

**Important safeguards to retain:**

- Preserve the selected template hierarchy, supported providers, objective, campaign type, creative constraints, personalization, and provenance.
- Handle missing/expired session handoff with a clear recovery action (reselect template); never silently open an unrelated blank draft.
- Keep unsupported provider plans explicitly preview-only / unavailable; do not make them launchable through UI changes.
- Show business-model/template mismatch before the user commits to a template, not only after entering the builder.

### Flow C — Start from scratch

**Current route:**

- `/dashboard/campaigns/start` → `/dashboard/campaigns/new` without a handoff query.
- `resolveCampaignTemplate(...)` returns `manual`.
- The builder loads the saved Business Profile separately and currently pre-fills core business details where fields are still blank and untouched.
- Connected, selected advertising accounts determine which provider branches are available; the user still configures the campaign objective and provider details.

**Important safeguards to retain:**

- Do not invent a campaign objective, offer, audience, budget, location, schedule, or creative.
- Load verified Business Profile facts consistently with the other two flows.
- Do not overwrite any field the user has begun editing while the profile request is in flight.
- Make provider/account selection and the consequences of selecting Google, Meta, or both explicit.

---

## 3. Confirmed UX and data-flow problems

### A. The builder exposes implementation details instead of user decisions

The Google and Meta targeting sections combine recommendation matching, manual provider search, include/exclude controls, selected resources, and editable raw key fields. The screenshots show provider identifiers such as Meta city keys / Google geo-target resource values mixed into the same form as location names.

**Change:** keep provider IDs in structured form state and payload mapping. Display friendly names (city, region, country) as chips or selected rows. Put raw IDs behind an optional advanced/debug disclosure, never as the primary user-facing control.

### B. Recommendations and applied values are hard to distinguish

The UI has matching and applied states, but the user must interpret multiple panels and raw fields to understand the result.

**Change:** use a single status vocabulary and display it next to each recommendation:

- `Suggested` — AI/template/profile idea only.
- `Matching account` — provider lookup is in progress.
- `Matched` — provider returned a verified option.
- `Added to draft` — value is now in the editable campaign configuration.
- `Needs your choice` — multiple possible provider matches.
- `Unavailable` — no supported match or provider capability.
- `Confirmed` — advertiser reviewed the value for launch.

Do not claim `Applied` unless the value is reflected in the actual editable targeting state and the account used for lookup still matches the selected account.

### C. Business Profile hydration is not one consistent contract

The Template Finder has a saved profile plus separate saved personalization context. The manual builder independently loads the Business Profile. The template handoff passes business name, description, website, and campaign location override, while address/service-area facts are not consistently forwarded as structured targeting suggestions. The builder can separately load `targetLocations`, but address and service-area information is not consistently represented in the provider targeting experience.

**Change:** create one shared Business Context adapter and make the three flows consume the same normalized facts. Preserve source information and do not convert a street address or service area directly into an active radius target without user confirmation.

### D. Too many provider-specific controls are visible at once

The current five-step wizard includes many conditional Google and Meta inputs. Users see implementation-level controls even when they are irrelevant to the selected provider/campaign type.

**Change:** render only fields that are relevant to the chosen platform, campaign type, objective, destination, and creative format. Keep advanced controls collapsed. Do not show an asset warning for a text-only Google Search campaign.

### E. Template fit feedback arrives too late

`CampaignTemplateBuilderGuidance` already evaluates business-model and objective fit inside the builder. That is useful, but the same fit warning should be available on template cards/preview before the advertiser commits to a template.

**Change:** show a non-blocking fit badge and concise warning in browse cards and preview. Preserve the ability to proceed and customize; do not block solely on a domain mismatch.

### F. The current step labels describe internal structure, not user intent

Recommended labels:

| Current label | User-facing label |
|---|---|
| Campaign Basics | Goal & Business |
| Platform Settings | Platforms & Budget |
| Ad Groups / Ad Sets | Audience & Targeting |
| Ad Creation & Assets | Ads & Creative |
| Review & Create | Review & Launch |

---

## 4. Target experience

### Entry page

Show three clearly distinct choices when an AI draft exists:

1. **Continue your AI draft** — show business/campaign name, selected providers, last saved state, and any provider needing attention.
2. **Choose a campaign template** — explain that the user will answer a few business questions and choose a guided starting point.
3. **Start from scratch** — explain that verified Business Profile details will be prefilled, but campaign settings remain under the user's control.

When no AI draft exists, show the two new-campaign choices without leaving an empty/ambiguous AI card.

### Shared builder header

- Campaign name and goal.
- Entry source: `AI draft`, `Template`, or `Manual`.
- Provider selection and selected account names (not raw IDs).
- Five-step progress with completed / needs attention / not started states.
- A concise notice: `Draft only — nothing is published until you review and confirm.`

### Step 1 — Goal & Business

- Show prefilled business name, website, business description, and campaign objective.
- Show source tags such as `Business Profile`, `AI draft`, or `Template recommendation`.
- Let the user edit all unlocked fields.
- Explain any template objective lock and why it exists; allow the user to deselect the affected provider or change template where applicable.

### Step 2 — Platforms & Budget

- Use friendly provider/account cards for Google Ads and Meta Ads.
- Show connection state, selected account name, currency, and what is available for the selected campaign type.
- Present budget and schedule in plain language; do not show a fabricated budget when the source did not provide one.
- Provider/account/resource lookups remain bound to the currently selected account.

### Step 3 — Audience & Targeting

- Start with a compact summary: included locations, excluded locations, age/gender (where supported), and audiences.
- Show locations as human-readable chips, e.g. `Bhopal · Madhya Pradesh · India`.
- Use one location search interaction with an explicit `Include` / `Exclude` choice.
- Separate `Suggested locations` from `Locations in this draft` and make the transition visible.
- For ambiguous results, ask the advertiser to choose. For exact account-backed matches, it is acceptable to populate the editable draft, but mark the source and keep the final launch confirmation.
- Keep city keys, country codes, region IDs, Google resource names, and other provider identifiers hidden in internal state/payload mapping.
- Put radius and other advanced geo options beside the friendly location they affect, not in a detached raw-key block.

### Step 4 — Ads & Creative

- Show only the creative format supported by the selected campaign and provider.
- Explain what copy and assets are required, which are already available, and what is missing.
- Distinguish `recommended copy` from advertiser-confirmed claims/offers.
- Show the correct asset requirements for Search, Display, Performance Max, Demand Gen, Meta Single Image, Video, or Carousel; avoid irrelevant asset warnings.

### Step 5 — Review & Launch

- Show one human-readable summary per provider.
- Include goal, account, campaign type, budget/schedule, audience, creative, and conversion destination.
- Show blockers separately from warnings and recommendations.
- Require explicit confirmation before any live provider mutation.
- Explain the expected initial delivery state (paused where that is the existing create contract).
- After creation, present provider-by-provider success/partial/failure and safe recovery actions.

---

## 5. Shared data architecture

Add a normalized campaign-start context (or equivalent typed adapters) without replacing the existing backend request DTOs:

- `fromOnboardingAiRun(run)`
- `fromTemplateHandoff(restoredTemplate)`
- `fromManualBusinessProfile(profile, savedContext)`

The normalized draft should carry:

- `origin`: `ONBOARDING_AI | TEMPLATE | MANUAL`
- stable `draftId` / `sourceId`
- business profile facts and optional personalization
- shared campaign brief and objective
- selected providers and account bindings
- provider-specific settings
- targeting suggestions and verified provider matches
- creative copy, formats, and asset references
- per-field provenance and state

Recommended per-field metadata:

```ts
{
  value: unknown;
  source: "USER_INPUT" | "BUSINESS_PROFILE" | "AI_DRAFT" | "TEMPLATE" | "ACCOUNT_LOOKUP" | "DEFAULT";
  status: "SUGGESTED" | "LOOKUP_PENDING" | "MATCHED" | "ADDED_TO_DRAFT" | "NEEDS_CONFIRMATION" | "CONFIRMED" | "UNAVAILABLE";
  userEdited: boolean;
  requiresConfirmation: boolean;
}
```

### Merge and overwrite rules

1. A user-edited value always wins and must not be overwritten by an async profile/lookup response.
2. An explicit user choice or confirmation wins over any earlier recommendation.
3. Provider IDs/resources may only come from the selected account's authenticated lookup or a confirmed, account-bound saved draft field.
4. AI/template suggestions can prefill editable text and propose settings, but must retain their source and confirmation requirement.
5. Business Profile facts can prefill factual business fields; they must not be turned into unverified provider resources or campaign targeting IDs.
6. Defaults are used only where the product already defines a safe default and must be visibly distinguishable from supplied facts.

**Important distinction:** `Added to draft` is not the same as `Confirmed for launch`. A location or audience can appear in the editable draft while still requiring advertiser review at the final step.

---

## 6. Flow-specific implementation requirements

### AI draft adapter

- Continue loading by `aiDraftRunId`; do not create a new onboarding run.
- Map the blueprint and provider drafts through one typed adapter.
- Preserve provider draft statuses (`AVAILABLE`, `NEEDS_ATTENTION`, `SUCCEEDED`, blocked/unavailable states) and expose them in the UI.
- Keep `readSavedAiConfirmedField` semantics for provider resource IDs; do not promote unconfirmed IDs to selected provider settings.
- Show AI-proposed business facts and targeting separately from provider-verified settings.
- Preserve recovery redirects for already-created or partially-created provider campaigns.

### Template adapter

- Keep the existing Template Finder's business profile + saved personalization experience.
- Add fit/mismatch feedback to template cards and preview, not only the builder guidance panel.
- Preserve template hierarchy, supported provider list, campaign objective, creative format constraints, and marketing playbook.
- Carry the Business Profile's address/service-area facts into the normalized context as suggestions. Do not silently convert them into radius targeting or provider IDs.
- Keep the session-handoff failure message and give the user a one-click way to return to template selection.
- Re-check the current branch's one-pending-handoff behavior and browser back/forward cases as part of regression tests.

### Manual adapter

- Load Business Profile once and pass the normalized result into the builder instead of maintaining a separate, differently prioritized prefill path.
- Prefill verified facts (business name, website, description, industry/business model, saved preferred locations/languages) where they are relevant.
- Keep profile-derived locations as suggestions until they have an account-backed match and have been reviewed in the draft.
- Preserve in-progress manual edits while profile loading or provider lookups complete.
- Keep campaign objective and provider-specific values unselected when no reliable source exists.

---

## 7. Phased delivery plan

### Phase 0 — Align branch and stabilize the baseline (P0)

- Confirm local working tree is aligned with `feature/ai-campaign-setup` HEAD before making changes.
- Compare the uploaded/local `page.tsx` with the current branch source. The uploaded copy places the invalid-field focus effect in `CampaignEntry`, before the `CampaignBuilder` component owns `step`; the current GitHub branch places that effect inside `CampaignBuilder` after its `step` state. Do not reintroduce the stale version.
- Reproduce and close runtime errors from the current branch, including template and onboarding routes.
- Record the currently passing focused checks and the existing full-repository baseline separately.

**Exit criteria:** current branch builds/renders the three entry routes without the `step` runtime failure; no new provider mutation path is introduced.

### Phase 1 — Normalize all three entry flows and field hydration (P0)

- Add/finish typed adapters for AI run, template handoff, and manual Business Profile.
- Centralize source metadata, field hydration, user-touched protection, and async merge behavior.
- Ensure profile address/service areas, target locations, languages, and business context are consistently carried as facts/suggestions.
- Add regression tests for value precedence, account binding, confirmed provider IDs, template handoff restore, and no cross-flow state leakage.

**Exit criteria:** all three flows produce the same normalized builder draft shape; user edits are never overwritten; provider IDs are not guessed.

### Phase 2 — Redesign the entry page and shared wizard hierarchy (P1)

- Make the three routes explicit and explain what each option does.
- Simplify the five-step labels and add a clear progress/readiness indicator.
- Add a persistent campaign summary and source labels.
- Use progressive disclosure for advanced provider settings.
- Add non-blocking template-fit warnings to cards and preview.

**Exit criteria:** a first-time advertiser can identify the correct starting route and understand what each wizard step is asking them to do.

### Phase 3 — Rebuild Google and Meta location UX (P1)

- Replace raw ID textareas as the default interface with readable selected-location chips/list rows.
- Unify search, include/exclude mode, ambiguous matching, and selected-location summary.
- Keep resource IDs and country codes in structured state and payload adapters.
- Add status/source labels and a clear undo/remove action.
- Keep advanced radius and provider-specific details accessible but collapsed.

**Exit criteria:** no raw provider ID is required for a normal advertiser to configure locations; included and excluded targeting is understandable before launch.

### Phase 4 — Simplify provider-specific settings and creative readiness (P1)

- Audit visible controls against provider + campaign type + destination + creative format.
- Hide irrelevant inputs and show only requirements for the chosen setup.
- Make budget, schedule, audience, conversion, Page/Pixel/Form, and asset readiness statuses clear.
- Correct any false warnings (especially visual assets on text-only Search) without weakening validation.

**Exit criteria:** users see only relevant fields, and every blocking validation message points to a visible field and a clear correction.

### Phase 5 — Final review, recovery, and end-to-end validation (P0 release gate)

- Build a human-readable review summary that matches the final request payload.
- Verify blockers/warnings, explicit live confirmation, idempotency, paused-create behavior, partial provider success, and recovery routes.
- Add browser E2E coverage for each entry flow and cross-flow navigation.
- Run focused tests, TypeScript, lint, and production build; reconcile all failures with the current branch baseline.
- Revisit `FIRST_RELEASE_REVIEW.md` findings separately before production release. The UX work must not be treated as resolving its API URL, TypeScript/build suppression, auth ordering, OAuth, idempotency, raw-error/debug-output, or repository-hygiene release gates.

**Exit criteria:** all three routes pass their browser tests; the final summary matches the submitted payload; no campaign is created without explicit advertiser confirmation; production release blockers are either fixed and verified or explicitly kept as release blockers.

---

## 8. Test matrix and acceptance criteria

| Scenario | Expected result |
|---|---|
| Onboarding AI draft with Google only | The saved run is loaded; only eligible Google provider draft values are shown; confirmed resources remain account-bound. |
| Onboarding AI draft with Meta only | Same behavior for Meta; Page/Pixel/Form and targeting remain subject to their own lookup/confirmation rules. |
| AI draft with one provider needing attention | Recovery or attention state is shown; no unsafe full-campaign duplicate is offered. |
| Template with matching business model | Business details, template hierarchy, objective, supported providers, copy, and creative requirements survive handoff. |
| Template with physical/online domain mismatch | A non-blocking warning appears in card/preview and remains visible in builder. |
| Template with ambiguous location suggestions | The user sees readable candidates and chooses; no raw key is required. |
| Template handoff missing from session storage | A clear message and return-to-picker action appear. |
| Start from scratch with saved profile | Verified business facts prefill; no unsupported objective, budget, offer, targeting, or creative is invented. |
| Start from scratch without saved profile | Empty editable fields and clear guidance appear; no misleading success state. |
| Profile/API load finishes after user begins editing | User edits remain untouched. |
| Google Search text-only campaign | No visual-asset requirement warning is shown unless the selected Search configuration actually requires one. |
| Google + Meta selected | Each provider has its own account/currency/readiness summary; shared objective constraints are explained. |
| Browser refresh/back/forward and flow switching | The correct draft identity is restored; values from another flow/template do not leak into the current draft. |
| Final Review | Displayed configuration matches the serialized create request; live action remains explicitly confirmed. |

---

## 9. Non-goals and guardrails

- Do not replace the existing Google Ads or Meta Ads create services as part of the UX refactor.
- Do not loosen provider capability registries, allowlists, account binding, preflight, or backend validation.
- Do not automatically publish, activate, upload, or create resources as a side effect of loading an AI draft or template.
- Do not guess budgets, bids, dates, offers, conversion IDs, Page/Pixel/Form IDs, audiences, or geolocation resource IDs.
- Do not remove advanced functionality; progressively disclose it.
- Do not push or open another PR until the user explicitly asks. Work should stay on `feature/ai-campaign-setup` and be accumulated for the requested push/review workflow.

---

## 10. Recommended execution order

Start with **Phase 0**, then do **Phase 1** before visual redesign. This prevents polishing a form that still hydrates the three sources differently. Once the normalized draft and precedence rules are tested, implement the entry-page / wizard redesign, then the location UX, then provider-specific simplification and E2E/release checks.

**Definition of done:** all three creation paths feel like one coherent product, every prefilled value has a trustworthy source, every provider ID is hidden behind a friendly label, the user understands what is draft vs recommendation vs confirmed, and the final launch summary accurately reflects what will be sent to Google Ads / Meta Ads.
