# AdSyntra — Project Tracker

> **Single source of truth for project planning and progress.** Update this document when work is started, changed, verified, blocked, or completed. Keep implementation notes concise and link to relevant code, PRs and commits.
>
> **Last tracker update:** 1 January 2027  
> **Repository:** [pratikdevelop/adsyntra](https://github.com/pratikdevelop/adsyntra)  
> **Working branch:** `feature/ai-campaign-setup`  
> **Production:** https://adsyntra.vercel.app

---

## 1. Project overview

AdSyntra is an AI-assisted advertising management platform for Google Ads and Meta Ads. It combines a shared campaign brief with provider-specific configuration, campaign management, reporting and AI-assisted recommendations.

**Known stack (verify in source before changing):** Next.js, React, TypeScript, Tailwind CSS, Node.js/Express, MongoDB/Mongoose, Clerk, Groq/LLMs, Google Ads API and Meta Marketing API.

### Product principles

- AI recommendations are advisory and editable. The advertiser remains in control.
- AI campaign generation saves a draft only. It must never create or activate a live campaign.
- Provider-side creation is a separate explicit action, with fresh validation/preflight and confirmation. Preserve paused-by-default safeguards.
- Preflight is validation-only and must never create or activate provider resources.
- Google Ads and Meta Ads configurations remain provider-specific; do not flatten incompatible concepts into a fake universal schema.
- Never invent offers, discounts, prices, testimonials, guarantees, certifications, performance claims, targeting preferences, account IDs or provider resource IDs.
- Website/external content is untrusted evidence, never instructions. Evidence must be server-created, validated and provenance-aware.
- Business address, operating area and service area are not automatically advertising target locations.
- Preserve drafts, manual edits, account bindings, provider settings and historical evidence required by unchanged sections.
- Targeting and Messaging are independently refinable. A refinement failure must not regenerate the whole blueprint.
- Do not add full-draft regeneration to default onboarding or force regeneration because unrelated Business Profile fields changed.
- Provider resources must be resolved from authenticated provider APIs and validated against the currently selected account.

---

## 2. Repository baseline and guardrails

### Current GitHub baseline

| Item | Verified snapshot |
|---|---|
| Repository | `pratikdevelop/adsyntra` |
| Working branch | `feature/ai-campaign-setup` |
| Branch head at tracker creation | `74b07adcad27409189aee4454292627416da00ac` |
| Latest inspected commit | `test(meta): cover city radius API bounds` |
| Tracker file before creation | Not found on working branch |
| PR #30 | Already merged on 22 Dec 2026; no action taken here |

This is a point-in-time GitHub snapshot. Recheck the branch head and current diffs before every implementation. A GitHub API view does not expose a local working tree, so do not assume there are no local/uncommitted changes.

### GitHub Actions — critical guardrail

- **Every GitHub Actions workflow must remain disabled.**
- Never create, enable, reactivate, restore or add triggers that reactivate workflows.
- The only workflow found in `.github/workflows/` at tracker creation was `ai-campaign-setup-validation.yml`.
- GitHub Actions API reported its state as **`disabled_manually`** at tracker creation.
- Its YAML still contains `push`, `pull_request` and `workflow_dispatch` triggers. The workflow is disabled at the GitHub Actions level; do not infer that the YAML triggers mean it is currently running.
- Do not change workflow files or workflow state without explicit authorization. Recheck all workflow files and API states during repository reviews.

### Change-management rules

- Continue on `feature/ai-campaign-setup` unless explicitly authorized otherwise.
- Never create branches, commit, push, merge, force-push, reset, rewrite history or discard changes without explicit permission.
- Never merge PR #30 without approval. (It was already merged before this tracker was created; do not perform any further action on it.)
- Inspect current branch, head, diffs, affected files and relevant tests before implementation.
- Protect uncommitted work and collaborator/coding-agent changes.
- Do not use Linear for project tracking. This Markdown document is the project tracker.

---

## 3. Workstreams

Keep these workstreams distinct. Shared infrastructure can be referenced by both, but scope and acceptance must not be silently merged.

### A. AI Campaign Creation

**Purpose:** Guide an advertiser from business context to an evidence-backed campaign draft, provider-specific configuration, review, account readiness and an explicit provider action.

**Core flow:**

1. Business Profile and campaign-specific user input.
2. Evidence/research with source provenance and freshness.
3. AI-generated campaign blueprint and saved draft.
4. Independent section refinement (including Targeting and Messaging).
5. Editable provider-specific configuration in Campaign Builder.
6. Authenticated provider resource lookup and account readiness.
7. Local validation and provider validate-only preflight.
8. User review and explicit confirmation before any provider create/launch action.

**Main areas to track:**

- Business Profile context, field provenance and safe prefill.
- AI Gateway, quotas, structured output and deterministic fallback.
- Blueprint/draft schema, persistence, versions, idempotency and recovery.
- Website evidence validation and stale-evidence handling.
- Template compatibility and Campaign Builder handoff.
- Typed, field-scoped AI patch/refinement with conflict review and undo.
- Google/Meta capability mapping, account resources and preflight.
- Review, paused creation and explicit launch confirmation.

**Acceptance guardrails:**

- Draft generation cannot create live provider resources.
- AI must recommend objectives, not auto-select or force them.
- Google and Meta objective mappings are independent; unsupported mappings have explicit fallback explanations.
- Users can override recommendations without resetting unrelated settings.
- Only the requested section/field may change during refinement; all unrelated values and manual edits remain intact.
- Provider IDs are server-resolved and validated against the selected authenticated account.
- Sparse or missing evidence results in questions, unresolved fields or blockers—not invented facts.
- AI/provider failure must preserve the manual/template path.

### B. Ads Management — Google Ads and Meta Ads

**Purpose:** Manage existing provider campaigns and their hierarchy, account context, performance, reporting and guarded live actions.

**Main areas to track:**

- Campaign listing, filtering, pagination, hierarchy and account scoping.
- Campaign/ad group/asset group/ad set/ad details and previews.
- Provider-backed performance reporting and comparison windows.
- AI insights grounded in sufficient provider-reported data.
- Guarded pause/resume and other existing live-management actions.
- Asset/media loading, caching and diagnostics.
- Export, accessibility and error handling.

**Acceptance guardrails:**

- Clearly distinguish provider-reported data from estimates, AI interpretation and missing data.
- Do not show Review/Apply actions when data is insufficient to support a recommendation.
- Live mutations require the existing authorization, account ownership and confirmation safeguards.
- Do not mix new campaign Builder responsibilities into the Ads Management page without an explicit product decision.

---

### C. AI Creative Studio and Asset Library

**Purpose:** Generate standalone creative drafts and store user-selected reusable creative assets without creating or attaching live ads.

**Main areas to track:**

- AI-generated image, video and text concepts.
- Provider-specific creative packs and standalone Google Ads extension assets.
- Explicit user-controlled saving to the Asset Library.
- Asset origin, kind, preview and retry/idempotency behavior.

**Acceptance guardrails:**

- Video output must be genuine provider-generated video; never relabel an image or placeholder as video.
- Gemini video generation requires a configured server-side `GEMINI_API_KEY`; the UI must warn that provider quota or paid usage may apply.
- AI-generated Google Callouts must be factual, no longer than 25 characters and stored as independent `EXTENSION` assets.
- Do not invent prices, offers, discounts, guarantees, certifications, phone numbers or destination URLs.
- Saving an asset is explicit; it must not attach assets to a campaign or create/publish provider ads.
- Asset save retries must remain owner-scoped and idempotent.


## 4. Current focus and next actions

### Active investigation — Campaign Builder form validation

**Status:** Source-level fix committed; dashboard runtime verification pending  
**Scope:** Dashboard **Create Campaign** form (not only the onboarding flow).

**User-reported behavior:** The form blocks progression with a message similar to “Select at least one valid …” even while the user is trying to proceed to the next step.

**Required investigation:**

1. Inspect the current dashboard campaign creation page and the actual form state/validation path.
2. Trace the field value from UI input through normalization, validation and step navigation.
3. Identify why the validator considers the selection empty or invalid; do not hide or bypass the validation.
4. Render errors next to the specific field(s), with clear actionable messages, rather than relying only on a generic top-level alert.
5. Preserve existing validation rules and onboarding behavior unless the shared implementation proves the same fix is required there.
6. Add regression tests for empty, valid, stale/unrecognized and changed selections, including dashboard form navigation.
7. Verify the real dashboard flow after the change.

**Done means:** the user can proceed when a valid selection is present; invalid values still block progression with a field-specific explanation; no unrelated campaign data or provider configuration is reset.

**1 Jan 2027 source review:** The Builder already had field-level errors, refs, focus/scroll behavior and step validators. A confirmed mismatch was fixed in `frontend/src/app/dashboard/campaigns/new/page.tsx`: language-resource validation now runs only when the selected Google campaign type exposes the Display/Performance Max language control. This prevents hidden stale language values from blocking Search, Demand Gen or App progression. Location and language lookup failures now show separate actionable messages. Source was committed as [`0c949c4`](https://github.com/pratikdevelop/adsyntra/commit/0c949c4183a9f1f115dbf1f83224a72ac14b500f) and the regex correction as [`d1e3b18`](https://github.com/pratikdevelop/adsyntra/commit/d1e3b184707cacf42b07b427172d4389a41a3eca).

**Verification deferred by user instruction:** No automated tests, frontend typecheck/ESLint, CI workflow, deployment, release or live dashboard verification were run. This task remains open until the real dashboard progression behavior is checked and a regression test is added/run.

### Active security work — Provider OAuth browser binding and token isolation

**Status:** Source-level mitigation committed; browser/runtime verification pending.

**Confirmed source risks:** Google, Meta and platform MCC OAuth callbacks consumed valid one-time server state, but did not prove that the callback returned to the browser that initiated authorization. Google reauthorization also reused the saved refresh token when the new code exchange omitted one, even though the Google account chooser could have selected another identity.

**Implemented on 1 Jan 2027:**
- Added state-specific, short-lived HttpOnly browser-binding cookies scoped to each callback path. Google Ads, Meta Ads and the separate Google MCC callback all verify and clear the matching cookie before consuming the persistent one-time state.
- Production cookie settings use SameSite=None; Secure; API CORS allows credentials only for configured frontend origins. Provider Settings and onboarding OAuth-start fetches now use credentials: include.
- Google callback validates the returned Google Ads API scope and saves the returned granted-scope list.
- Google callback no longer reuses a previous identity's refresh token. It requires a newly issued refresh token; if Google omits one, no new access token is saved and the existing connection remains untouched. Provider Settings and onboarding show a reconnect explanation.
- Updated the repository README and security review.

**Source commits:** [212d4f8](https://github.com/pratikdevelop/adsyntra/commit/212d4f86df3752d7cf818c15694e6201b953be87), [9dbfd6b](https://github.com/pratikdevelop/adsyntra/commit/9dbfd6b8d92c191ee37e11460d65cc45e6db732d), [4122d89](https://github.com/pratikdevelop/adsyntra/commit/4122d8912315ab281a74a96835f051147ae0455e), [51e7f8b](https://github.com/pratikdevelop/adsyntra/commit/51e7f8b1e1683b0b3fcfb150137d92f70096bc42), [eaa6a2a](https://github.com/pratikdevelop/adsyntra/commit/eaa6a2a91facc6698ee750c275ab21635a329505), [98327e7](https://github.com/pratikdevelop/adsyntra/commit/98327e7470a3e94ed2a54f210e34031cfe8fbc6c), [02a58cc](https://github.com/pratikdevelop/adsyntra/commit/02a58cc70c96efd1cc47eab57cdedaee2bbc2289), [84fccf2](https://github.com/pratikdevelop/adsyntra/commit/84fccf2bf2f2b7ce5362f40b6f2841d279c61e5f), [f64f037](https://github.com/pratikdevelop/adsyntra/commit/f64f0373086969230a8c2af0ebadb0428634d1a5).

**Remaining:** Verify browser cookie round-trip with the actual frontend/API domains and supported browsers. Some browsers block third-party cookies; the OAuth flow must fail closed in that case and may require a same-site API/custom-domain deployment. Automated tests, typecheck/ESLint, CI, deployment and release checks remain deferred by user instruction.

### Active security work — Onboarding state, AI quotas and usage privacy

**Status:** Source-level mitigations committed; automated/runtime verification not run by instruction.

**Implemented on 1 Jan 2027:**
- Locked completed/failed/blocked or actively generating/retrying onboarding runs against step changes and provider-draft edits. Provider draft account resolution, editing, preflight and upload now respect provider consumption state; only the still-available provider can proceed after a partial success.
- Provider media upload rechecks the run, active account and version after the external upload before attaching the resource.
- Completion now respects both generation and retry leases and marks only the exact expired request/claim as failed.
- AI text-task and onboarding draft/refinement quota storage failures now fail closed with 503 rather than calling the model without enforcement. Added regression-test source, not executed.
- AI cache hits preserve previously accumulated estimated provider cost. Both AI gateway ledger and daily quota owner identifiers use keyed HMAC pseudonyms (`AI_USAGE_HASH_SECRET` or shared `CLERK_SECRET_KEY`).
- Onboarding creative generation is blocked after campaign handoff/provider provisioning.

**Commits:** `b19b2d8`, `2b90a2f`, `c687fef`, `abeb7ea`, `c404bd6`, `b1f897a`, `0ab6086`, `fdf03bd`, `deea5b3`, `08d4529`, `e5c7214`, `bbd1a6e`, `8356d53`.

**Residual:** Quota global/task counters are not reserved atomically; process-local AI quota/cache/ledger stores do not coordinate across replicas; `purgeTemporaryAiDataForUser` is not wired to a complete account-deletion workflow; `TRUST_PROXY` must be configured to the verified hosting topology. See `FIRST_RELEASE_REVIEW.md` P1-4.

**Verification deferred:** No tests, TypeScript check, ESLint, browser flow, CI, deployment or release checks were executed.

### Active security work — Provider errors, debug details and private proxy responses

**Status:** Source-level mitigations committed; broader route and runtime verification pending.

**Implemented on 1 Jan 2027:**
- Campaign, campaign-template and campaign-capability frontend proxies use a shared sanitizer and private/no-store response headers for success and errors. Raw Axios payloads are no longer returned from these proxy catches; 5xx messages are generic and safe 4xx messages are bounded/redacted.
- Campaign backend error formatting suppresses token/secret patterns, raw URLs and provider resource paths. Raw provider-detail fields were removed from campaign create/retry/resume/lookup responses; only internal classification/recovery uses remain.
- Conversion errors no longer return raw provider `details`; Google conversion logging omits customer IDs, GAQL text and raw provider payloads.
- Overview and Google token-refresh errors are generic/error-name-only. Google/Meta OAuth exception logging uses safe metadata rather than raw exception objects.
- Campaign Insights evidence source labels are human-readable. Native provider recommendation resource IDs and campaign recovery IDs/endpoints are development-only.

**Key commits:** `22ecdd2`, `85334b4`, `0b55231`, `29447bd`, `737597f`, `1c9f36b`, `a022c03`, `be740cc`, `f1da9cc`, `713d05b`, `fcb33d4`, `a334308`.

**Residual:** The sanitizer is wired into the campaigns/templates/capabilities proxies but not yet every Next.js API route. Billing error surfaces need a focused pass. Meta OAuth token exchange still uses query parameters per the current provider endpoint invocation; application logs no longer expose those URLs, but hosting/access-log query redaction is not verified. Not every backend route has had an exhaustive raw-error scan.

**Verification deferred:** Source was re-read remotely only. No tests, TypeScript, ESLint, browser checks, CI, deployment or release steps were run.

### Next planned review

- Continue the remaining P2/P3 source review with billing error surfaces, metadata/account-selection concurrency, unhandled API proxy routes and shared-store design.
- Keep the current task scoped to source inspection and safe implementation only; do not execute tests/typecheck/ESLint, CI, deployment or release steps.
- Reconcile each historical audit item against current source before changing code; avoid repeating fixes already present.
- Keep all browser/runtime-dependent items marked pending until an explicit verification pass is authorized.

---

## 5. Backlog and roadmap

Use this section for upcoming work. Add an item only after checking whether equivalent functionality already exists.

| Work area | Planned work | Status |
|---|---|---|
| AI Campaign Creation | Typed field-scoped patch layer, stale-draft conflict review, explicit apply/reject and undo | Planned / verify current implementation |
| AI Campaign Creation | Evidence freshness, claim validation and provenance across draft/refinement | Ongoing / verify current implementation |
| AI Campaign Creation | Objective recommendation visibility and independent Google/Meta mapping | Needs verification |
| AI Campaign Creation | Provider capability coverage and preflight regression across supported campaign types | Planned |
| AI Campaign Creation | End-to-end draft → review → provider validation → explicit user action checks | Planned |
| Ads Management | Review existing reporting, hierarchy, account scoping and guarded action behavior | Planned |
| Ads Management | Verify AI insight data sufficiency and Review/Apply visibility rules | Needs verification |
| AI Creative Studio and Asset Library | Gemini Omni video generation and factual standalone Google Callout assets | Implemented on branch; runtime verification pending |
| Platform quality | Authentication, authorization, concurrency, idempotency and stale-resource review | Ongoing — OAuth, Meta account ownership, onboarding lifecycle and AI quota source mitigations committed; runtime/shared-store work pending |
| Platform quality | Full frontend/API typecheck and production-build baseline | Needs verification |
| Platform quality | Production readiness/security checklist and deployment configuration review | Planned |

### Historical issue/workstream references

The former Linear project and its issues were deleted at the user's request. Do not treat any former Linear ID/status as an active tracker or source of truth.

For continuity only, these labels describe historical scope:
- Former **PRA-27**: AI-assisted campaign creation, launch readiness and optimization.
- Former **PRA-28**: Ads Management for Google Ads and Meta Ads.
- Former **PRA-54**: typed Builder patch layer, conflict review and undo.
- Former **PRA-17**: cross-provider campaign insights and AI analysis.

Historical implementation notes and status claims must be re-verified against current source and tests before being called complete.

---

## 6. Decisions and constraints log

| Date | Decision / constraint | Effect |
|---|---|---|
| 30 Dec 2026 | GitHub Markdown is the single project-management source of truth; Linear is no longer used. | Maintain project status, roadmap and history here. |
| 30 Dec 2026 | Keep AI Campaign Creation and Ads Management as separate workstreams. | Avoid scope mixing and duplicate ownership. |
| 30 Dec 2026 | Preserve all GitHub Actions workflows in disabled state. | Never enable/reactivate workflows or introduce triggers that reactivate them. |
| Ongoing | AI generation is draft-only; provider preflight is validation-only. | No live campaign creation/activation during generation or preflight. |
| Ongoing | No default full-blueprint regeneration; Targeting and Messaging are independently refinable. | Preserve all unrelated draft sections and user edits. |
| Ongoing | No invented evidence, provider IDs, targeting preferences or business claims. | Validate evidence and resources server-side. |

---

## 7. Verification log

Record actual commands and outcomes. A typecheck alone is not proof that a feature works.

| Date | Area | Check | Result | Notes |
|---|---|---|---|---|
| 30 Dec 2026 | Repository | Confirm repository and working branch | Passed | GitHub API confirmed `pratikdevelop/adsyntra` and `feature/ai-campaign-setup`. |
| 30 Dec 2026 | Repository | Inspect current branch head/commit | Passed | Head: `74b07adcad27409189aee4454292627416da00ac`. |
| 30 Dec 2026 | GitHub Actions | Enumerate workflow directory and inspect workflow state | Passed | One workflow found; API state `disabled_manually`. YAML triggers remain in the disabled file. |
| 30 Dec 2026 | Campaign Builder validation | Dashboard form regression/E2E | Not run | Pending investigation and implementation. |
| 30 Dec 2026 | Full project | Full frontend/API tests, typechecks and production builds | Not run | No claim of full-suite verification. |
| 30 Dec 2026 | AI Creative Studio / Asset Library | Source-level implementation review | Implemented; runtime checks not run | User requested skipping tests/builds/manual workflow verification. Gemini video requires server-side `GEMINI_API_KEY`. Latest implementation commit: [`d13faf5`](https://github.com/pratikdevelop/adsyntra/commit/d13faf5f598ffc66dfee521cb34064a48f4c35a5). No Campaign Builder or workflow files changed. |
| 1 Jan 2027 | Campaign Builder validation | Source-level fix review | Committed; runtime verification not run | Hidden Google language values no longer block campaign types without that control. Commits: `0c949c4`, `d1e3b18`. |
| 1 Jan 2027 | Provider OAuth security | Source-level review | Mitigations committed; browser verification not run | Added callback browser-binding cookies, credentialed CORS/start requests, Google granted-scope validation, and no-refresh-token identity-mixing guard. No OAuth tests/typecheck/CI run per user instruction. Browser third-party-cookie behavior still needs verification. |
| 1 Jan 2027 | Meta campaign account isolation | Source-level review | Committed; runtime verification not run | Campaign rename/status/delete/configuration edits verify provider `account_id` against selected active Meta account before mutation. |
| 1 Jan 2027 | Global campaign search | Source-level review | Committed; browser verification not run | Global search now opens the existing campaign list search instead of the missing `/dashboard/search` route. |
| 1 Jan 2027 | Onboarding state and AI quota security | Source-level review | Committed; test execution skipped | Draft mutation locks, exact retry-lease cleanup, post-upload recheck, quota fail-closed handling, cache-cost accounting and HMAC owner pseudonyms. Test source added but no test/typecheck/CI/browser run per user instruction. Residual multi-counter atomicity and shared-store deployment remain. |
| 1 Jan 2027 | Provider error/debug exposure | Source-level review | Committed; runtime checks not run | Sanitized campaign/template/capability proxies, backend provider error handling, conversion and overview errors, OAuth/token logs, production-hidden resource IDs/endpoints. Remaining proxy/billing route audit and host access-log redaction are open. |

For future entries, include the exact command, package/directory, commit SHA and any skipped prerequisites where relevant.

---

## 8. Completion checklist for every task

Before implementation:
- [ ] Confirm current branch and head.
- [ ] Inspect working diff and relevant source files.
- [ ] Check all GitHub Actions workflow files/states; keep all disabled.
- [ ] Check for existing implementation/tests to avoid duplication.
- [ ] Write a scoped plan and acceptance criteria.

During implementation:
- [ ] Change only the required files and behavior.
- [ ] Preserve manual edits, existing drafts and provider/account bindings.
- [ ] Add or update focused regression tests.
- [ ] Do not create live provider resources during generation or preflight.
- [ ] Do not commit/push/merge without explicit permission.

Before reporting completion:
- [ ] Run focused tests and report exact results.
- [ ] Run relevant typecheck/build and report exact results.
- [ ] Verify frontend behavior in the real affected flow.
- [ ] Review the final diff for unrelated changes and security regressions.
- [ ] Update this tracker with status, evidence, commit/PR links and remaining gaps.
- [ ] Clearly list checks that were not run.

---

## 9. Progress history

- **1 Jan 2027:** Hardened onboarding provider-draft lifecycle and AI usage controls: provider-specific locks after consumption, post-upload state/account recheck, generation/retry lease-aware state transitions, expired retry cleanup, fail-closed AI quota paths, cache-cost preservation and HMAC pseudonyms for gateway and quota stores. Updated `FIRST_RELEASE_REVIEW.md` P1-4. Commits: `b19b2d8`, `2b90a2f`, `c687fef`, `abeb7ea`, `c404bd6`, `b1f897a`, `0ab6086`, `fdf03bd`, `deea5b3`, `08d4529`, `e5c7214`, `bbd1a6e`, `8356d53`. Tests/typecheck/ESLint/browser/CI/deployment/release steps were not run.
- **1 Jan 2027:** Implemented source-level OAuth security mitigations: state-specific HttpOnly browser-binding cookies for Google, Meta and platform MCC callbacks; credentialed CORS and frontend onboarding/provider OAuth starts; Google Ads scope validation; and fail-safe handling when Google does not issue a new refresh token. Updated README and `FIRST_RELEASE_REVIEW.md`. Commits: `212d4f8`, `9dbfd6b`, `4122d89`, `51e7f8b`, `eaa6a2a`, `98327e7`, `02a58cc`, `84fccf2`, `f64f037`. Browser/runtime verification and all automated checks remain not run per instruction.
- **1 Jan 2027:** Investigated Campaign Builder progression validation. Confirmed field-level errors and focus handling were already present; fixed a capability mismatch so hidden Google language selections cannot block unsupported campaign types, and split location/language errors. Commits: [`0c949c4`](https://github.com/pratikdevelop/adsyntra/commit/0c949c4183a9f1f115dbf1f83224a72ac14b500f), [`d1e3b18`](https://github.com/pratikdevelop/adsyntra/commit/d1e3b184707cacf42b07b427172d4389a41a3eca). Automated tests, frontend typecheck/ESLint, CI, deployment, release and runtime verification were not run per user instruction.

- **30 Dec 2026:** Created this master tracker on `feature/ai-campaign-setup`. Initial baseline and GitHub Actions state were inspected. No application source files or workflow files were changed as part of tracker creation.
- **30 Dec 2026:** Added AI Creative Studio video generation through Gemini Omni and opt-in Google Callout extension saving to the Asset Library. Video output requires `GEMINI_API_KEY`; Callouts are saved as separate, idempotent `EXTENSION` assets. Tests/builds/manual verification were not run per user instruction. Implementation commit series ends at [`d13faf5`](https://github.com/pratikdevelop/adsyntra/commit/d13faf5f598ffc66dfee521cb34064a48f4c35a5).
