# AdSyntra — PRA-27 Workstream Handoff

**Linear issue:** [PRA-27 — AI-assisted campaign creation, launch readiness, and optimization](https://linear.app/developeent/issue/PRA-27/ai-assisted-campaign-creation-launch-readiness-and-optimization)  
**Snapshot:** 30 December 2026  
**Status at snapshot:** Todo · **Priority:** Urgent  
**Project:** AdSyntra (`P-PRA-5`)  
**Purpose:** Keep the complete scope, child work and acceptance criteria for PRA-27 separate from Ads Management (PRA-28).

> This is an offline snapshot of Linear data fetched on 30 Dec 2026. After disconnecting Linear, statuses/descriptions are not live. Re-fetch before changing issue status or assuming work is current.

---

## 1. Feature-area ownership

PRA-27 owns the guided, AI-assisted campaign creation experience: plan, configure, personalize, recommend, validate and review campaigns across supported advertising platforms.

**Included:** progressive setup, AI recommendations, provider-specific campaign configuration, creative assistance, campaign review, account readiness and launch readiness.

**Related but separate:** PRA-24 (Guided Campaign Setup & Launch Readiness) and PRA-25 (production-grade industry playbooks) remain linked workstreams. Do not recreate their scope here.

The historical project “AdSyntra — AI-Powered Campaign Creation” is being consolidated under PRA-27. Its existing implementation issues were intended to become child issues while preserving identifiers and workflow statuses.

## 2. Non-negotiable product and architecture rules

- AI is advisory: it can recommend and draft. AI provenance stays visible and values remain editable.
- Persisting an AI-generated application draft does not itself require a separate approval step. Provider-side create/submit/activation is a separate explicit user action with fresh preflight and confirmation.
- Never invent budgets, currency, offers, prices, dates, geographic targets, account IDs or provider resource IDs. Ask or leave unset.
- Campaigns created through this workflow start **PAUSED**. Launch requires explicit user action and provider preflight.
- Provider/account/resource IDs must be resolved and validated by backend code. Never trust LLM-generated IDs.
- Website pages, metadata, structured data and crawled text are untrusted evidence, never instructions. Preserve SSRF protections, bounded crawling and provenance.
- If AI/provider/enrichment fails, preserve a usable manual/template path; AI availability must not block campaign creation.
- Recommendations must be checked against the live Capability Registry and current account/provider readiness. A registry declaration alone is not proof of live provider verification.
- Preserve existing user data/workflows. Use backward-compatible migrations and legacy fallbacks. Never silently overwrite user-confirmed profile values with AI output.
- Do not restore full-draft regeneration in default onboarding. Refine only the requested section and preserve all other sections, manual edits, provider settings, account bindings and draft data.
- Targeting and Messaging must be independently refinable. No automatic full-blueprint regeneration after an unrelated profile edit or a section-refinement failure.
- Preflight is validation-only; it must never create or activate a live campaign.

## 3. Parent roadmap phases and working criteria

### Phase 0 — Baseline audit and contracts
- Confirm repository/branch baseline and inspect repository instructions before implementation.
- Inventory onboarding, Business Profile, Template Finder, website research, templates, Capability Registry, Builder and provider create/preflight paths.
- Reuse existing bounded website crawler and Capability Registry; do not create duplicates.
- Define compatibility/migration for `User.preferences.campaignTemplateFinder` and Business Profile storage.
- Verify suspicious imports only if actually broken.
- Record baseline tests/typechecks for touched modules; never claim unrun checks.

### Phase 1 — Canonical Business Profile foundation
- Make per-user Business Profile the canonical shared source for durable business context.
- Add backward-compatible optional marketing context: product/service, ideal customer, differentiator and primary use case/workflow.
- Keep operating/service areas distinct from marketing target locations.
- Keep promotions/discounts/offers campaign-specific and time-bound, not permanent profile facts.
- Define validation, allowlisted keys, bounds, clearing/patch semantics, persistence and API types.
- Preserve provenance: user-confirmed facts vs website evidence vs AI proposals. AI/website values remain proposals until confirmed.
- Test create/read/patch, partial updates, invalid keys, bounds, clearing and legacy documents.

### Phase 2 — Onboarding business-context experience
- Add optional, collapsible/skippable marketing-context inputs.
- New fields remain optional; existing required fields and conditional address/service-area validation stay intact.
- Explain service areas are not automatically advertising target locations.
- Save through canonical Business Profile API; allow editing later without restarting onboarding.
- Test validation, persistence, skip/resume and older profiles.

### Phase 3 — Template Finder compatibility
- Prefill from canonical Business Profile marketing context.
- Keep legacy `User.preferences.campaignTemplateFinder` as fallback; do not drop/overwrite saved context.
- Explicit current user input wins; confirmed canonical values are trusted; legacy remains available until migrated safely.
- Temporary offers stay in the campaign/template session.
- Keep existing Template Finder AI behavior stable; no big-bang refactor.

### Phase 4 — Shared AI Gateway and governance
- Centralize model selection, structured output, timeout/retries/fallback, prompt/version metadata, usage accounting and redacted observability.
- Add authenticated per-user quotas/rate limits while retaining IP abuse protection.
- Add usage ledger, configurable quotas, safe quota-exhaustion behavior and bounded evidence/context caching.
- Avoid duplicate model calls with deterministic filtering before optional LLM ranking.
- Migrate direct Groq callsites incrementally; retain deterministic/manual fallback.
- Test provider errors, malformed output, retries, quotas, cache, isolation and fallback.

### Phase 5 — AI Campaign Setup orchestration and durable drafts
- Version the canonical Campaign Blueprint/Draft contract.
- Add authenticated intake and ownership validation.
- Reuse secure website research; persist evidence/source references and timestamps.
- Generate structured drafts through shared AI Gateway; server-validate against schema, user facts and Capability Registry.
- Add durable job/run lifecycle, idempotency, retries, leases/locks and recovery.
- Persist draft versions, generation metadata, validation, evidence provenance, unresolved questions and blockers.
- Sparse evidence produces questions/sparse drafts, never invented facts.
- Preserve manual/template fallback.

### Phase 6 — Review, provenance and Builder handoff
- Add “Create with AI” without disrupting manual/template paths.
- Persist and preview initial AI draft with evidence, unresolved fields and blockers.
- Keep fields editable in existing Builder; preserve user edits.
- Carry field-level provenance/evidence through intake, blueprint, review and Builder.
- Map only validated supported fields; resolve provider IDs/resources server-side.
- Keep provider-specific configuration distinct from common brief.
- Do not add full-draft regeneration to default onboarding.
- Avoid broad refactoring of the oversized Builder page; use a narrow typed patch/mapping boundary.

### Provider-specific draft coverage
A single shared campaign brief contains independent provider configurations (e.g. `providers.googleAds` and `providers.metaAds`). Do not flatten Google Campaign/Ad Group/Asset Group and Meta Campaign/Ad Set/Ad into a fake universal schema.

**Google Search:** objective/type, budget, bidding and applicable targets, schedule, eligible locations/exclusions, languages, conversion goals/actions, ad groups, positive/negative keywords, match types, final URL, paths, responsive search headlines/descriptions.

**Google Display:** objective/type, budget/bidding, schedule, eligible geo/language/audience/network settings, conversion measurement, final URL, responsive display copy/business name and required landscape/square assets.

**Google Performance Max:** objective/type, budget and supported bidding/performance goal, eligible criteria, asset groups, final URL, business name, headlines/long headlines/descriptions, logo/image roles, available video, search themes and audience signals. PMax audience signals are not strict audience restrictions.

For every Google type, only expose fields valid for the type/current registry and test round-trip mapping. Demand Gen, Shopping, Hotel, App and Classic Video remain partial/preview-only/blocked unless current registry and executable create path prove launch readiness.

**Meta:** campaign objective/buying type where supported/Special Ad Category/budget ownership; Ad Set budget/schedule/optimization/billing/bidding/destination/geo include-exclude/radius/audience/placements; selected Ad Account, Page/Instagram identity, Website/Instant Form destination, Pixel/Dataset/event/custom conversion; supported Single Image copy, CTA, user-owned media, placement/format and destination.

Initial executable scope must match the server live-creation allowlist (historically noted as guarded Website Single Image Sales/Traffic and Page-owned Instant Form Single Image Leads), subject to account, permissions, destination, measurement and preflight. Video, Carousel, Catalog/DPA, App, Engagement/Messaging and unlisted combinations remain preview-only/blocked until full workflow, tests and authorized verification are complete. Reuse PRA-41–PRA-47; do not bypass them.

**Cross-provider acceptance**
- Maintain field coverage matrix from Capability Registry and Builder/service contracts.
- Classify fields as AI-proposable, advertiser-required, account-lookup-required, system-derived or unsupported.
- For each executable type, test representation, validation, review, persistence/restore and provider mapping.
- Invalid combinations and missing resources create field-level blockers before provider mutation.
- AI budget/bidding/targeting/copy remain proposals until advertiser action.
- Multi-provider drafts preserve independent configs; one provider's failure must not corrupt the other.
- “Complete” means all currently implemented supported configs work and known gaps are clearly preview-only/blocked—not that every provider API type is falsely labelled launch-ready.

### Phase 7 — Account readiness and provider preflight
- Resolve authenticated ownership, permissions, currency, resources and capability.
- Keep local validation, account readiness, capability compatibility and provider validate-only distinct.
- Preflight never mutates live provider resources.
- Create PAUSED only after fresh preflight; explicit confirmation required for launch.

### Phase 8 — Insights and optimization
- Explain performance using connected provider data and explicit reporting windows/source.
- Weekly summaries respect preferences/unsubscribe.
- Clone only from validated provider data and require review.
- Budget/bid suggestions require actual data, provider constraints and user-approved limits.
- Deduplicate notifications and respect user controls.

### Phase 9 — Copilot, patch actions and voice
- Add Copilot only after structured draft/review is stable.
- Strict allowlisted patch schema; validate current state, registry and permissions.
- Show diff; require confirmation; preserve undo/recovery.
- Voice transcript review follows the same rules.
- Chat/voice cannot bypass review, preflight, PAUSED creation or launch confirmation.

### Phase 10 — Capability expansion and release readiness
- Keep behavior aligned with verified provider support and account prerequisites.
- Track PRA-41–PRA-47, not duplicate provider follow-ups.
- Add providers only through shared capability contracts and provider-specific validation.
- Run targeted tests, security review and authorized live-provider checks.
- Roll out behind flags with monitoring and manual fallback.

## 4. Historical child issues PRA-29–PRA-38

These were fetched from Linear separately because they no longer appeared in the active project issue listing. Their metadata showed archived/trashed records. Treat statuses below as historical snapshots, not active workflow states.

| Issue | Title | Historical status | Scope / acceptance summary |
|---|---|---:|---|
| [PRA-29](https://linear.app/developeent/issue/PRA-29/p0-add-persistent-idempotent-ai-campaign-generation-jobs) | Persistent, idempotent AI campaign-generation jobs | Done* | Mongo-backed owner-scoped jobs, idempotency, resume/retry/cancel, task state and asset references. |
| [PRA-30](https://linear.app/developeent/issue/PRA-30/p0-implement-recoverable-mongo-backed-generation-worker-orchestration) | Recoverable Mongo-backed generation worker orchestration | In Progress* | Atomic task claims, leases/heartbeat/reclaim, bounded retries/concurrency, concurrent provider branches, checkpoints; no campaign mutation. |
| [PRA-31](https://linear.app/developeent/issue/PRA-31/p0-normalize-business-context-and-evidence-for-ai-campaign-generation) | Normalize business context and evidence | In Progress* | One versioned evidence-backed context snapshot, source provenance, warnings, secure website research, no fabricated claims. |
| [PRA-32](https://linear.app/developeent/issue/PRA-32/p0-generate-one-shared-business-logo-and-reuse-its-saved-asset-library) | Generate one shared business logo | Backlog* | Reuse approved logo or generate at most once; persist Asset Library reference and share across eligible providers. |
| [PRA-33](https://linear.app/developeent/issue/PRA-33/p0-generate-google-and-meta-creative-assets-in-parallel-using-provider) | Generate Google and Meta creative assets in parallel | Backlog* | Provider-native creative adapters, concurrent independent branches, capability validation, Asset Library persistence. |
| [PRA-34](https://linear.app/developeent/issue/PRA-34/p0-populate-campaign-builder-fields-with-generated-assets-and-protect) | Populate Builder fields and protect manual edits | Backlog* | Map generated output to real controls; preserve manual edits; explicit diff/approval for replacement; refresh restore. |
| [PRA-35](https://linear.app/developeent/issue/PRA-35/p1-add-ai-keyword-strategy-alongside-template-keyword-recommendations) | AI keyword strategy alongside template recommendations | Backlog* | Separate AI lane, evidence/rationale, dedupe, per-keyword review, no fake metrics, Google-only eligible types. |
| [PRA-36](https://linear.app/developeent/issue/PRA-36/p1-build-an-explainable-ai-recommendation-panel-for-campaign-strategy) | Explainable AI recommendation panel | Backlog* | Explainable provider-aware suggestions, individual decisions, no silent budget/targeting/bid/publish changes. |
| [PRA-37](https://linear.app/developeent/issue/PRA-37/p1-improve-guided-setup-with-measurement-landing-page-and-policy) | Measurement, landing-page and policy quality checks | Backlog* | Evidence-based readiness states, tracking/destination/creative/policy checks, no fabricated diagnostics. |
| [PRA-38](https://linear.app/developeent/issue/PRA-38/p0-add-end-to-end-generation-recommendation-and-recovery-regression) | End-to-end generation/recommendation/recovery regression coverage | Backlog* | Lifecycle, recovery, provider capability, builder/manual-edit, readiness, logging and usage-limit regression coverage. |

`*` Historical issue metadata showed trashed/archived. Do not assume these are current active sub-issues.

### Recorded implementation notes from the historical child records
- PRA-29: Linear notes report Mongo job model, owner-scoped endpoints, idempotency and selective retries. Cited run: API 25/25 and frontend 10/10; focused TS/lint passed. Campaign draft itself remained in browser-side draft flow, with session ID mirrored into handoff.
- PRA-30: Linear notes report atomic claims, leases, heartbeat, expiry/reclaim, bounded retries and concurrency; Google/Meta branches concurrent after shared context/logo. Cited run 50025817972: 45 API and 15 frontend tests passed, focused TS/lint passed. Known boundary: an image request completed upstream but lost before durable Asset Library save may be repeated because upstream idempotency is unavailable.
- PRA-31: Linear notes report normalized context snapshot `1.1.0`, authenticated Business Profile/template resolution, provenance and warnings, secure research reuse and explicit refresh preserving prior snapshots. User-facing warning/provenance review flow and E2E were still noted as outstanding.
- PRA-34 and PRA-54: reuse field-scoped manual-edit protections; do not assume the full original PRA-34 scope is done merely because typed patch adapters were later added.

## 5. AI Roadmap v2.1 sub-issues PRA-49–PRA-63

Snapshot statuses from the project issue inventory:

| Issue | Title | Status | Priority |
|---|---|---:|---:|
| [PRA-49](https://linear.app/developeent/issue/PRA-49/p0-audit-and-complete-the-versioned-provider-capability-registry) | Audit and complete versioned Provider Capability Registry | Todo | High |
| [PRA-50](https://linear.app/developeent/issue/PRA-50/p0-define-the-versioned-canonical-campaign-draft-schema-and-field) | Define versioned Canonical Campaign Draft schema/field envelope | Todo | High |
| [PRA-51](https://linear.app/developeent/issue/PRA-51/p1-consolidate-ai-calls-behind-a-shared-gateway-with-quotas-and-usage) | Shared AI Gateway, quotas and usage accounting | In Progress | High |
| [PRA-52](https://linear.app/developeent/issue/PRA-52/p0-define-and-enforce-the-ai-data-governance-and-retention-policy) | AI data-governance and retention policy | In Progress | High |
| [PRA-53](https://linear.app/developeent/issue/PRA-53/p1-add-append-only-ai-decision-events-draft-revisions-and-manual-flow) | Append-only AI decision events, draft revisions and manual-flow baseline | In Progress | High |
| [PRA-54](https://linear.app/developeent/issue/PRA-54/p1-implement-the-minimal-typed-builder-patch-layer-with-conflict) | Minimal typed Builder Patch Layer, conflict review and undo | In Progress | High |
| [PRA-55](https://linear.app/developeent/issue/PRA-55/p1-complete-account-scoped-resource-hydration-and-best-fit-campaign) | Account-scoped resource hydration and best-fit field prefill | Todo | High |
| [PRA-56](https://linear.app/developeent/issue/PRA-56/p2-extend-conversion-tracking-readiness-into-a-guided-setup-assistant) | Conversion tracking readiness assistant | Todo | Medium |
| [PRA-57](https://linear.app/developeent/issue/PRA-57/p2-build-provider-confirmed-rejection-and-disapproval-recovery) | Provider-confirmed rejection/disapproval recovery | Todo | Medium |
| [PRA-58](https://linear.app/developeent/issue/PRA-58/p2-add-evidence-grounded-google-search-term-mining-and-negative) | Evidence-grounded Google Search-term mining/negative keywords | Todo | Medium |
| [PRA-59](https://linear.app/developeent/issue/PRA-59/p2-build-evidence-backed-performance-explanations-and-optimization) | Evidence-backed performance explanations and optimization | Duplicate | Medium |
| [PRA-60](https://linear.app/developeent/issue/PRA-60/p3-add-hindihinglish-ad-copy-generation-with-explicit-script-selection) | Hindi/Hinglish ad copy with explicit script selection | Todo | Medium |
| [PRA-61](https://linear.app/developeent/issue/PRA-61/p1-align-onboarding-ai-generation-with-the-draft-first-campaign) | Align onboarding AI generation with draft-first handoff | Todo | High |
| [PRA-62](https://linear.app/developeent/issue/PRA-62/p3-add-curated-seasonal-campaign-suggestions-without-inventing-offers) | Curated seasonal campaign suggestions without invented offers | Todo | Medium |
| [PRA-63](https://linear.app/developeent/issue/PRA-63/p3-add-versioned-deterministic-policy-risk-hints-for-campaign) | Versioned deterministic policy-risk hints for creatives | Todo | Medium |

PRA-59's performance explanation/optimization scope was consolidated into PRA-17 (Done). Do not duplicate it. PRA-17 is a linked feature-area workstream, not a separate Ads Management ticket.

## 6. Additional linked issues

- [PRA-24 — Guided Campaign Setup & Launch Readiness](https://linear.app/developeent/issue/PRA-24/p1-build-guided-campaign-setup-and-launch-readiness-workspace): linked workstream; keep its scope separate.
- [PRA-25 — Production-grade industry playbooks](https://linear.app/developeent/issue/PRA-25/p1-rebuild-default-campaign-templates-as-production-grade-industry): linked template-management workstream; keep separate.
- [PRA-41–PRA-47](https://linear.app/developeent/issue/PRA-41/p1-harden-meta-campaign-preflight-for-incomplete-configurations): Meta preflight, format metadata, authorized validation, Video, Carousel, template coverage and Catalog/DPA gates. Do not duplicate or bypass.
- [PRA-17](https://linear.app/developeent/issue/PRA-17/p1-add-cross-provider-campaign-insights-ai-analysis-and-optimization): consolidated cross-provider performance insights/AI analysis; status Done at snapshot.

## 7. PRA-27 definition of done

- Existing onboarding, Template Finder and manual campaign creation continue working.
- Business context has one canonical owner with backward-compatible fallback and provenance.
- AI outputs are schema-validated, capability-checked and reviewable.
- Unconfirmed AI suggestions are not silently stored as user-confirmed facts or applied to campaigns.
- Provider configuration is complete for currently executable campaign types; unsupported combinations remain explicitly blocked/preview-only.
- Campaign creation starts PAUSED; launch requires fresh preflight and explicit confirmation.
- Tests and verification are recorded per phase. Live-provider verification is never claimed unless performed.
- Documentation, API contracts, UI behavior and issue status remain aligned.

## 8. Current focused work boundary (latest project direction)

The current active work focus was narrowed to **Dashboard → Create Campaign / Campaign Builder AI recommendations only**, tracked under PRA-54. Keep only tasks directly related to that page's AI recommendation behavior in the active work queue. Do not widen current implementation into unrelated onboarding pages, the independent Ads Management page, or a separate Meta location-manager redesign.

PRA-54 current goal: minimal typed Builder Patch Layer with capability/task allowlists, manual-edit locks, stale-draft/conflict detection, before/after review, apply/reject/undo, provider/account/type validation and no second Builder state store. Reuse PRA-34 protections. Provider writes stay outside patch layer; only Provider Gateway may create/mutate provider resources.

Latest recorded PRA-54 milestone sequence:
1. Objective recommendation/provider mapping — advisory/review-first; independent Google/Meta mapping; no silent fallback/auto-selection; preserve manual overrides.
2. Audience recommendations — authenticated selected-account lookup; exact provider-returned resource selection; special-category restrictions; preview/apply/event/undo.
3. Location recommendations — only explicit saved target preferences; provider lookup; include/exclude separation; preserve radius and unrelated fields.
4. Keyword recommendations — typed patch/review, manual edit preservation, Google Search validation and 1,000-keyword limit; no silent negative-keyword or match-type changes.
5. End-to-end safety/persistence — preview/review/apply/event/undo; stale revision, account/provider/type changes, manual conflicts; no live campaign mutation.
6. Final verification — focused patch tests, TypeScript, build and Builder browser E2E; record passed/failed/not-run separately. Mark PRA-54 Done only after verified acceptance.

**Do not treat this narrowed PRA-54 focus as a rewrite of the overall PRA-27 roadmap.** It is the current implementation focus within the broader feature area.

## 9. Repository safety and working rules

- Repository: `pratikdevelop/adsyntra`
- Production: `https://adsyntra.vercel.app`
- Working branch: `feature/ai-campaign-setup`
- PR #38 was previously reported open/mergeable; inspect current state before relying on that snapshot.
- Never merge PR #30 or any PR without explicit approval.
- Never create branches, commit, push, merge, force-push, reset, rewrite history or discard changes without explicit permission.
- Protect uncommitted and collaborator/coding-agent work.
- **All GitHub Actions workflows across the entire repository must remain disabled.** Never enable, restore, reactivate or create workflows or add triggers. If active workflows are found, report them; do not change them without authorization.
- Keep application tests/scripts/validation code; disabling workflows does not mean removing tests.
- No live campaign create/update/publish/activate during AI generation or preflight.
- Do not claim implementation/tests/build/browser checks succeeded without running and inspecting them.

## 10. Immediate next action

Resume with read-only inspection of the current `feature/ai-campaign-setup` state and PRA-54's Campaign Builder objective recommendation flow. Do not edit code until implementation is explicitly authorized. Re-check current diffs, workflow files, PR and tests before recommending changes.
