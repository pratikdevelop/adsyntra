# AdSyntra — PRA-28 Workstream Handoff

**Linear issue:** [PRA-28 — Ads Management: Google Ads & Meta Ads](https://linear.app/developeent/issue/PRA-28/ads-management-google-ads-and-meta-ads)  
**Snapshot:** 30 December 2026  
**Status at snapshot:** Backlog · **Priority:** Urgent  
**Project:** AdSyntra (`P-PRA-5`)  
**Purpose:** Keep Ads Management requirements and child issues completely separate from PRA-27 AI Campaign Creation.

> This is an offline snapshot of Linear data fetched on 30 Dec 2026. After disconnecting Linear, statuses/descriptions are not live. Re-fetch before changing issue status or assuming work is current.

---

## 1. Feature-area ownership

PRA-28 is the single parent for secure, reliable and actionable Ads Management for connected Google Ads and Meta Ads accounts.

**Frontend:** `frontend/src/app/dashboard/ads/page.tsx` and supporting Ads Management UI/utilities.  
**Backend:** `api/src/routes/ads.routes.ts`, Google Ads and Meta Ads services, account authorization, preview, insights and ad lifecycle actions.  
**Providers:** Google Ads and Meta Ads.

Campaign-template creation and AI campaign creation remain separate feature areas. Link dependencies where needed; do not duplicate their scope in PRA-28.

## 2. Original baseline recorded in Linear

The existing experience already:
- Loads connected Google and Meta accounts from connections API.
- Lists Google standard ads, Meta ads, Performance Max asset groups and linked assets.
- Resolves creative media through Asset Library.
- Shows summary cards, provider filters, status/search, refresh, pagination, diagnostics and ad-detail modal.
- Was initially primarily read-only.

## 3. Workstream-wide requirements

### Security and account boundaries (P0)
- Every Ads Management read, preview and mutation must be scoped to authenticated user and authorized selected/stored account.
- Verify provider connection belongs to same user/provider and is connected.
- Normalize Google customer IDs and Meta `act_` account IDs consistently.
- Never trust query-string account ID alone.
- Verify requested campaign/ad group/ad set/ad belongs to authorized account.
- Reject cross-account parent/resource IDs without leaking whether another user's resource exists.
- Keep consistent 401/403/404 behavior.

### API correctness and provider capabilities (P1)
- Normalize records/status semantics while retaining provider-native details.
- Keep Performance Max linked assets distinct from standard ad instances/counts.
- Implement provider-native pause/resume; expose edit/delete only where safely supported.
- Require confirmation, provider-specific validation, idempotency/audit behavior and read-back verification for mutations.
- Provide official Meta previews and clearly labelled simulated previews; Google official previews only where supported.
- Add Meta ad-level Insights and configurable reporting periods; define currency, timezone, attribution and metric semantics.
- Improve pagination, deduplication, asset caching, partial-failure handling and provider API observability.

### Frontend workflow and usability (P2)
- Account/campaign/ad-group/ad-set, format/type, lifecycle and policy filters.
- Better detail content, responsive behavior and diagnostic explanations.
- Correct loading/empty/error/permission states.
- Safe ad-level actions, optional table/list view, sorting, safe bulk operations, CSV export and saved views where useful.
- Keyboard accessibility, Escape handling, focus management and screen-reader semantics.

### Quality/release gate
- Test routes, services, account boundaries, pagination, duplicates, previews, metrics/date ranges, mutation confirmation and frontend interactions.
- Run frontend lint/build and API tests/typecheck/build.
- Verify with authorized Google and Meta test accounts before claiming production readiness.

## 4. Child issues and their acceptance criteria

### [PRA-14 — Enforce authorized account scoping on ad listing APIs](https://linear.app/developeent/issue/PRA-14/p0-enforce-authorized-account-scoping-on-ad-listing-apis)
**Snapshot:** Backlog · Urgent

**Goal:** Every Ads Management request reads only resources belonging to authenticated user's connected and authorized AdSyntra accounts.

**Scope**
- Shared server-side resolver/guard for authenticated user's active, connected stored ad account.
- Verify provider, owner user ID, connection ID, active status and account membership.
- Decide and enforce whether request must use selected account or any stored authorized account.
- Centralize Google customer ID and Meta `act_` normalization.
- Apply guard to account lists, ad group/ad set lists, PMax groups/assets, previews, insights and mutations.
- Verify each requested campaign/ad group/ad set/ad belongs to authorized account.
- Consistent 401/403/404 without cross-user resource leakage.

**Acceptance**
- Changing `accountId` cannot expose another user's account.
- Account absent from stored authorized accounts is rejected even if token might access it.
- Selected-account mismatch/cross-account parent resource is rejected.
- ID normalization tests cover Google and Meta.
- Route tests cover Google/Meta list and hierarchy access.
- Legitimate selected-account flows continue to work.

**Historical implementation note:** Linear text records selected-account guard on Google/Meta list routes, connection ownership checks and ID normalization helper. It also says route-level tests, execution of test/typecheck/build remained required. Do not assume complete based on source notes alone.

### [PRA-15 — Provider-native ad pause/resume and guarded mutation actions](https://linear.app/developeent/issue/PRA-15/p1-add-provider-native-ad-pauseresume-and-guarded-mutation-actions)
**Snapshot:** Backlog · High

**Goal:** Make Ads Management actionable with pause/resume; expose edit/delete only when provider safely supports them.

**Scope**
- Provider-specific service methods and authenticated pause/resume routes for supported Google/Meta ad objects.
- Edit/delete/archive only for operations/fields actually allowed by provider; otherwise explain unsupported.
- Validate ad ID, account ownership, parent hierarchy and state transition.
- Use native provider payloads/enums; never assume Google and Meta share semantics.
- Confirmation for live mutations; validate-only/dry-run where available.
- Idempotency, normalized provider errors, audit events and post-mutation read-back.
- UI shows provider-confirmed state, not optimistic success.

**Acceptance**
- Pause/resume works for supported ad types on both platforms with authorized test accounts.
- Unsupported actions are disabled with provider-specific explanation.
- No cross-account mutations.
- Double-click/retry does not duplicate/conflict.
- Requested vs provider-confirmed state distinguished; refresh/retry path exists.
- Campaign-level status controls remain separate.

**Historical implementation note:** Linear records provider-specific Google `ad_group_ad` and Meta pause/resume endpoints, selected-account guards, Meta ownership verification, read-back verification and confirmation-gated detail-modal control for standard ads. Live-account verification was not recorded as run.

### [PRA-16 — Official and clearly labelled simulated ad previews](https://linear.app/developeent/issue/PRA-16/p1-add-official-and-clearly-labelled-simulated-ad-previews)
**Snapshot:** Backlog · High

**Goal:** Show existing ad rendering without confusing official provider preview with local simulation.

**Scope**
- Authorized Meta preview endpoint using existing service helper and account/ad ownership guard.
- Placement selector and responsive preview panel.
- Render provider-returned HTML/iframe safely with strict allowlist, restrictive sandbox/CSP; no arbitrary HTML execution.
- Google official preview only where available API supports it.
- Unsupported Google formats use local renderer from returned copy/URL/CTA/media.
- Label every result `Official platform preview` or `Local visual simulation`.
- Show generation time, expiry/refresh and unsupported-placement explanation.

**Acceptance**
- Meta previews only for returned supported placements and authorized ad IDs.
- Expired/missing preview can regenerate.
- Arbitrary HTML/untrusted iframe origins cannot execute.
- Unsupported Google formats never called official.
- Missing assets/permission errors have useful states.
- Mobile and desktop usable.

**Historical implementation note:** Meta official preview endpoint and placement selector/preview iframe were added; iframe sandboxed. Google official/local preview was not implemented in that batch.

### [PRA-17 — Cross-provider campaign insights, AI analysis and optimization recommendations](https://linear.app/developeent/issue/PRA-17/p1-add-cross-provider-campaign-insights-ai-analysis-and-optimization)
**Snapshot:** Done · High

**Goal:** Unified, evidence-backed performance and AI analysis from Campaign Listing for connected Google/Meta accounts.

**Product experience**
- Select campaign and reporting period.
- Review actual performance, metric trends, strengths/weaknesses/anomalies/opportunities.
- Explain underperformance with evidence and uncertainty.
- Typed prioritized recommendations with rationale, supporting metrics, freshness and proposed action.
- Budget guidance only when sufficient account history/provider evidence exists; labelled range, never silently change/prefill live budget.
- Platform-specific semantics; do not assume Google/Meta metrics are identical.

**Reporting**
- Authenticated account-scoped Google Ads and Meta Ads APIs.
- Shared date periods: Today, Yesterday, Last 7/14/30 days, This month, Last month and custom where supported.
- Show only returned/meaningful metrics: impressions, reach, frequency, clicks/link clicks, CTR, spend, CPM, CPC, conversions, value, CPA, ROAS.
- Preserve source, period, attribution window, timezone, account currency and freshness.
- Normalize Google micros and Meta spend without losing precision.
- Keep currencies separate unless approved FX design exists.
- Unavailable/unsupported metrics are unavailable, not zero; handle delayed data and zero denominators.
- Define freshness and sample-sufficiency before enabling AI analysis.

**Analysis/recommendations**
- Deterministic calculations for deltas, segments, outliers and thresholds; test independently.
- AI explains verified calculations/evidence; never invent metrics, causes, benchmarks or outcomes.
- Evidence-backed recommendation types only where data supports them (CTR outliers, budget-limited status, search-term waste, creative fatigue).
- Every recommendation includes source, period, freshness, data sufficiency, rationale, confidence/limitations and typed action.
- Low-volume/stale/insufficient data is inconclusive.
- Keep Google/Meta recommendations provider-native.
- Weekly digest may start deterministic; add AI only when evidence is reliable.

**User control**
- Recommendations advisory by default; inspect/accept/edit/reject.
- Apply action typed, previewable, validated against selected account and explicitly approved.
- AI never directly changes live campaign, targeting, creative, settings or spend.
- Accepted recommendations go through normal draft/review/provider validation.
- Record viewed/accepted/edited/rejected/applied outcomes with privacy controls.

**Acceptance**
- Google/Meta reporting periods aligned where supported.
- Official Meta Insights and authenticated selected Google account data.
- Metric definitions/currency/timezone/attribution/freshness inspectable.
- Missing/stale/delayed/unsupported/low-sample data handled honestly.
- Explanations trace to provider metrics and deterministic calculations.
- Recommendations have evidence, action and limitations.
- Budget suggestions require real history, are labelled ranges and never auto-change spend.
- Applying requires explicit approval and provider validation.
- Tests cover ranges, normalization, currencies, timezone/attribution, missing/stale/sample sufficiency, isolation, calculations, audit history and no-auto-apply.

**Scope boundaries**
- PRA-58 owns Google Search-term mining and negative-keyword recommendations; PRA-17 may consume verified output but must not duplicate ingestion/mining.
- PRA-59 performance explanations/optimization scope was consolidated into PRA-17. Do not create a parallel feature.
- Reuse shared AI Gateway PRA-51, governance PRA-52, decision events PRA-53 and other foundations when available.

### [PRA-18 — Separate Performance Max linked assets from standard ad records](https://linear.app/developeent/issue/PRA-18)
**Snapshot:** Backlog · High

**Workstream requirement:** Keep PMax asset groups and their linked assets as their own provider-native records. Do not count or display linked assets as ordinary standalone ads. Preserve hierarchy, parent relationships, provider identifiers and status semantics in normalized records and UI. Add tests for PMax listing, counts, filtering, detail view and mixed standard/PMax results.

*Note: The Linear issue's exact slug/URL was not returned in this fetch; use the identifier to open it in Linear.*

### [PRA-19 — Cache creative media lookups and harden ads pagination](https://linear.app/developeent/issue/PRA-19)
**Snapshot:** Backlog · High

**Workstream requirement:** Cache media/Asset Library resolution safely with owner/account-aware keys and bounded freshness; avoid duplicate lookups. Harden provider pagination, cursor/next-page handling, deduplication, partial provider failures and stable UI page state. Test cache isolation, stale refresh, duplicate pages, provider errors and mixed provider results.

*Note: The Linear issue's exact slug/URL was not returned in this fetch; use the identifier to open it in Linear.*

### [PRA-20 — Dedicated Ads Management API and frontend regression tests](https://linear.app/developeent/issue/PRA-20)
**Snapshot:** Backlog · High

**Workstream requirement:** Regression coverage for Ads Management API routes/services and rendered frontend. Cover authorization, provider mapping, pagination, PMax hierarchy, previews, metrics/date ranges, mutation confirmation and loading/error/empty states. Use mocked provider responses for deterministic tests, and keep authorized live-account checks separate.

*Note: Exact slug/URL was not returned in this fetch; use the identifier to open it in Linear.*

### [PRA-21 — Account and campaign hierarchy filters](https://linear.app/developeent/issue/PRA-21)
**Snapshot:** Backlog · Medium

**Workstream requirement:** Add account/campaign/ad group/ad set filters that respect provider hierarchy and selected-account ownership. Preserve filter state through refresh/pagination and avoid showing child resources outside selected parent/account. Add regression tests.

### [PRA-22 — Safe bulk actions and export](https://linear.app/developeent/issue/PRA-22)
**Snapshot:** Backlog · Medium

**Workstream requirement:** Provide bulk actions only for provider-supported, explicitly confirmed and authorized operations. Preview affected records, enforce account boundaries, use idempotency/audit/read-back, and show partial success per item. Export should respect filters, account permissions, provider semantics and privacy.

### [PRA-23 — Ad detail accessibility and diagnostics](https://linear.app/developeent/issue/PRA-23)
**Snapshot:** Backlog · Medium

**Workstream requirement:** Improve detail view diagnostics, responsive layout, keyboard navigation, Escape behavior, focus management, screen-reader labels and clear provider-specific errors/status. Do not hide partial failures or imply a provider state not confirmed by the API.

## 5. Additional Meta/template-related work items linked to Ads Management

These issues appeared in the same AdSyntra project inventory. PRA-28's feature-area description says campaign-template work remains separate; these are related provider/template dependencies, not permission to merge their scope into the Ads Management page.

### [PRA-41 — Harden Meta campaign preflight for incomplete configurations](https://linear.app/developeent/issue/PRA-41/p1-harden-meta-campaign-preflight-for-incomplete-configurations)
**Snapshot:** Todo · High  
Null-safe Meta config readers; structured blocked/unverified states for missing objective, optimization, destination, format, Page identity and required resources; always include `meta-live-creation-configuration` check; validation-only/live-create consistency; fail closed; no provider mutation when blocked/unverified.

### [PRA-42 — Complete provider creative-format metadata for every active template](https://linear.app/developeent/issue/PRA-42/p1-complete-provider-creative-format-metadata-for-every-active)
**Snapshot:** Todo · High  
Normalize provider plans/format metadata; Meta supported vs preview-only formats with detailed requirements; Google formats appropriate to type (Search is text-only RSA); preview-only formats never leak into executable hierarchy or live request; validate legacy and versioned templates compatibly.

### [PRA-43 — Validate guarded Meta template launch with an authorized test account](https://linear.app/developeent/issue/PRA-43/p1-validate-guarded-meta-template-launch-with-an-authorised-test)
**Snapshot:** Todo · High  
Verify Meta app configuration/scopes/Advanced Access/App Review/Business verification, selected Ad Account, Page `ADVERTISE` task/token, destination, Pixel/Dataset or Instant Form access. Provider validate-only and controlled live create for allowlisted Single Image combinations; all resources remain PAUSED; record eligibility and safe provider responses; no secrets in logs.

### [PRA-44 — End-to-end Meta Single Video creative creation](https://linear.app/developeent/issue/PRA-44/p2-implement-end-to-end-meta-single-video-creative-creation-for)
**Snapshot:** Todo · High  
Complete authorized video upload/processing, polling/retry, native video creative/story specs, format/placement validation, destination/CTA/copy, preserve Single Image path, keep unsupported combinations preview-only, PAUSED creation, consistent capability metadata and no duplicate uploads/resources.

### [PRA-45 — End-to-end Meta Carousel creative creation](https://linear.app/developeent/issue/PRA-45/p2-implement-end-to-end-meta-carousel-creative-creation-for-templates)
**Snapshot:** Todo · High  
Ordered carousel cards with media/headline/description/destination/CTA, card-count and placement requirements, provider-native creative creation, validate all media/Page/destination before mutation, safe retry, PAUSED resources, consistent catalog/preview/Builder/registry support.

### [PRA-46 — Expand Meta template coverage across supported objectives and business playbooks](https://linear.app/developeent/issue/PRA-46/p2-expand-meta-template-coverage-across-supported-objectives-and)
**Snapshot:** Todo · High  
Audit active templates against real Meta registry/live allowlist; only mark supported when objective, optimization, destination, format, placements and account prerequisites are implemented. Keep preview-only visible; Engagement/Messaging, App Promotion and extra Lead/Sales/Traffic combinations blocked until full workflow exists.

### [PRA-47 — Meta Catalog Dynamic Product Ads workflow](https://linear.app/developeent/issue/PRA-47/p2-complete-meta-catalog-dynamic-product-ads-template-and-launch)
**Snapshot:** Todo · High  
Keep separate `META_CATALOG_LIVE_CREATION_ENABLED` gate, default disabled. Dedicated Catalog/DPA prerequisites: Business, Ad Account, Catalog, Product Set, Pixel/Dataset, Page, products and destination. Validate ownership and implement provider-native hierarchy. All resources PAUSED; catalog metadata must not leak into Single Image path.

### [PRA-48 — Fix PR #30 validation and provider lookup regressions](https://linear.app/developeent/issue/PRA-48/fix-pr-30-validation-and-provider-lookup-regressions)
**Snapshot:** Done · High  
Historical scope: restore strict provider lookup validation; empty lookup must not authorize arbitrary account-owned IDs; preserve Meta geo-targeting validation; preserve personalization evidence/provenance protections. Its Linear text contains a historical CI instruction that conflicts with the current project-wide rule below; current project instructions take precedence.

## 6. Historical implementation and verification snapshot (16 Dec 2026)

Linear PRA-28 text recorded:
- Working branch at that time: `feature/ads-management-page-upgrade`.
- Latest reported implementation commit: `675d5c974a044f0ee23cdac8f21084355700923f`.
- Branch synchronized with updated `main`; reported merge commit `8bedfe48890d5d60f65f52043c6d7203336d0037`.
- Implemented work reportedly included selected-account authorization, Google/Meta pause/resume, Meta preview and Insights routes, listing/reporting improvements, PMax asset classification, pagination/media-cache improvements, filters/export, modal accessibility, regression utilities, mocked Express route tests and rendered React smoke tests.
- Reported API regression tests: 35/35 passed.
- Reported frontend tests: 9/9 passed.
- Targeted frontend ESLint: passed.
- API-wide TypeScript had 191 repository-wide diagnostics; none reported in changed Ads Management files. API build was skipped because global typecheck failed.
- Mocked route tests were not live MongoDB/provider-account integration tests. Authorized provider testing and full release verification remained necessary.

**Important:** This is a historical Linear note, not a fresh checkout/test run. Reinspect current repository branch and diffs before relying on it.

## 7. PRA-28 definition of done

- Every data read and mutation is scoped to authenticated user's authorized account.
- Standard ads and PMax linked assets are represented accurately and separately.
- Google/Meta listing, reporting, previews, pagination and diagnostics are reliable.
- Provider actions are confirmed, audited/idempotent where applicable and read-back verified.
- Partial failures are visible and never reported as complete success.
- Relevant automated tests, lint, typecheck and builds pass.
- Authorized provider-account verification is complete and recorded.
- Unsupported provider operations remain clearly disabled/blocked with honest explanations.

## 8. Scope boundary between PRA-27 and PRA-28

| Topic | PRA-27 owns | PRA-28 owns |
|---|---|---|
| Create campaign from AI/template | Yes | No |
| AI blueprint/draft generation and review | Yes | No |
| Campaign Builder AI recommendations/typed patches | Yes | No |
| Provider-specific campaign setup before creation | Yes | No |
| Campaign launch readiness/preflight in creation flow | Yes | No |
| Existing live ads listing and detail management | No | Yes |
| Existing live ad pause/resume | No | Yes |
| Existing live ad previews | No | Yes |
| Campaign performance listing/insights and AI explanation | Linked/consolidated PRA-17 | Ads Management entry point/integration; avoid duplicate analysis engine |
| Template catalog/format metadata | PRA-25 and PRA-41–47 | No |
| Provider account security | Shared backend foundation; each endpoint must enforce it | Direct ownership for Ads Management endpoints |

**Rule:** A feature touching both areas must have explicit dependency links and one clear implementation owner. Do not duplicate the same endpoint, recommendation engine or provider workflow under both parent issues.

## 9. Repository and safety rules

- Repository: `pratikdevelop/adsyntra`
- Production: `https://adsyntra.vercel.app`
- Current main working branch for ongoing work: `feature/ai-campaign-setup`. The old Ads Management branch above is historical; do not switch branches without explicit authorization.
- Never create branches, commit, push, merge, force-push, reset, rewrite history or discard changes without explicit permission.
- Never merge PR #30 without approval.
- Protect uncommitted and collaborator/coding-agent work.
- **All GitHub Actions workflows across the entire repository must remain disabled.** This supersedes any older Linear issue text that says to keep a workflow active. Never enable, restore, reactivate or create workflows or add triggers. Report active workflows; do not change them without authorization.
- Do not remove normal application tests/scripts/validation code.
- Inspect all workflow files when reviewing repository status.
- Never claim tests/build/browser/provider checks succeeded unless actually executed and inspected.

## 10. Current project focus

The latest explicit working direction narrowed active implementation to **Dashboard → Create Campaign / Campaign Builder AI recommendations (PRA-54)**. PRA-28 remains a separate feature area and should not be pulled into the current Builder AI recommendation work unless the user explicitly changes scope.

If resuming PRA-28 later, first inspect current repository state and issue-specific implementation evidence. Do not assume historical branch/test notes remain true.
