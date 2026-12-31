# Campaign Creation UX Pass — Implementation Status

## Phase 0 — Branch sync and stability

- Confirmed repository: `pratikdevelop/adsyntra`.
- Confirmed branch: `feature/ai-campaign-setup`.
- Confirmed branch head: `9717fa6cea2989385a51dc62342a7f8dc68c5256`, matching open PR #38's head at review time.
- Verified the invalid-field focus effect is inside `CampaignBuilder`, after the `step` state declaration. In the current branch file it is below `const [step, setStep]`; it is not in `CampaignEntry`.
- A complete project-wide unresolved-identifier scan and full Next.js build were not run because there is no writable local repository checkout or installed project dependency tree in this session. The apply script uses exact replacement checks and refuses to write if any expected source section differs.

## Phase 1 — Unified draft adapter and precedence

**New repository files when the bundle is applied:**

- `frontend/src/features/campaign-builder/campaign-draft-model.ts`
- `frontend/src/features/campaign-builder/campaign-draft-model.test.mjs`

The adapter exposes:

- `fromOnboardingAiRun(run)`
- `fromTemplateHandoff(restoredTemplate)`
- `fromManualBusinessProfile(profile, savedContext)`
- `mergeCampaignDraftField(current, incoming)`
- `markCampaignDraftFieldUserEdited(value)`

Every field carries `source`, `status`, `userEdited`, and `requiresConfirmation`. Existing user-edited fields win over async profile/lookup hydration. Address, preferred locations and service areas from the Business Profile remain suggestions; they are not converted into provider geo IDs.

## Phase 2 — Entry page and five-step Builder UX

**Builder-only file modified by the local apply script:**

- `frontend/src/app/dashboard/campaigns/new/page.tsx`

The script:

- normalizes all three start sources into the shared draft model;
- combines missing profile details without overriding values already supplied by the selected AI/template draft;
- tracks user edits for the shared campaign brief and objective;
- renames the steps to Goal & Business, Platforms & Budget, Audience & Targeting, Ads & Creative, and Review & Launch;
- adds entry-source, review-count, and field provenance tags;
- adds per-step Complete / In progress / Not started labels;
- keeps the persistent `Draft only — nothing is published until you review and confirm.` notice.

## Phase 3 — Google and Meta location UX

**Builder-only file modified by the local apply script:**

- `frontend/src/app/dashboard/campaigns/new/page.tsx`

The script:

- keeps exact provider location matches as suggestions until the advertiser explicitly clicks Apply;
- removes raw Google geo resource names from primary suggestion labels and chip fallbacks;
- adds human-readable Meta location labels and a separate Locations in this draft summary;
- keeps one Include / Exclude search mode for Meta locations;
- moves raw Meta provider keys, country codes and radius inputs into an Advanced targeting disclosure;
- preserves the existing provider IDs and targeting payload state underneath the UI.

Existing Meta targeting IDs that have not been resolved to labels are reported as existing targeting that needs a refreshed account match; the UI does not claim that these values are empty.

## Regression tests and checks run

- `campaign-draft-model.test.mjs`: **4 passed, 0 failed**.
- Strict TypeScript check of `campaign-draft-model.ts`: **passed**.
- TypeScript/JSX transpilation of the transformed Builder page in a disposable mock checkout: **passed**.
- Apply-script dry-run in that mock checkout: **passed**.

Not run: complete Next.js build, full repository typecheck, existing broad Campaign Builder test suite, provider preflight against connected Google/Meta test accounts, and browser E2E across all three entry paths.

## Coordination and delivery boundary

- No Template Picker files were modified: no `api/src/campaign-templates/*`, no `frontend/src/features/campaign-template-picker/*`, and no `frontend/src/app/dashboard/campaigns/template-picker/page.tsx`.
- No Google/Meta create service, capability registry, account-binding, preflight or backend DTO was changed.
- No Git commit, push, or new PR was created.
- **Important:** the connected GitHub branch was inspected but not written. This bundle includes a guarded local apply script to run from a writable checkout of `feature/ai-campaign-setup`. The mock apply check used the locally available Builder snapshot; it is not represented as a full build or as a write to PR #38.

## `FIRST_RELEASE_REVIEW.md` items untouched by this UX pass

This was intentionally a Campaign Builder UX/data-model pass, not a full production-hardening pass. The following audit areas remain outside scope:

- client/server API base URL resolution and hardcoded localhost fallbacks;
- `next.config.ts` TypeScript error suppression and broken/duplicate App Router test-page cleanup;
- asset upload authentication ordering and pre-auth memory/resource exhaustion risk;
- campaign-create authentication ordering and pre-auth request mutation;
- Google and Meta OAuth state/CSRF/session binding and cross-identity refresh-token handling;
- Google App/Demand Gen bidding mapping, onboarding regex validation, and Google account/resource normalization defects;
- campaign capability/spec drift and AI image-generation gateway/quota/governance bypasses;
- campaign create/retry idempotency, concurrent submit handling, selected-account active-state checks, and Meta local ownership checks for rename/status/delete;
- raw provider errors, debug response UI, token metadata/logging, and cache-control gaps;
- dashboard error boundaries, route protection and landing-page redirect issues;
- onboarding state-transition guards, AI quota fail-open behavior, retention/purge endpoint and trusted-proxy configuration;
- tracked storage/assets, `learning_API` ignore pattern, test-page exposure, and example-environment cleanup.

These must remain release gates and should not be inferred as fixed by the Builder UX bundle.
