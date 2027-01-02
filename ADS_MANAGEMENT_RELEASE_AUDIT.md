# Ads Management Release Audit

**Audit date:** 2 January 2027  
**Repository:** `pratikdevelop/adsyntra`  
**Branch:** `feature/ads-management-page-upgrade`  
**Main sync:** The branch was confirmed at 0 commits behind `main` before the Ads Management implementation updates in this work.  
**Scope:** Ads Management frontend and supporting Google Ads / Meta Ads listing, hierarchy, preview, insights, status and ad-creation paths.

## Executive assessment

**Implementation is in place for the requested v1 flows, but release verification is still outstanding.** The page now has platform/campaign/ad-group-or-ad-set/status/format/search filters, account-scoped lifecycle and preview/insights routes, and a guarded Create Ad flow for Google Responsive Search Ads and Meta Single Image / Single Video creatives. Live creation defaults to paused and requires explicit confirmation plus persisted idempotency.

Automated tests, TypeScript checks, frontend lint/build and real provider test-account operations were **not executed** from this environment. Do not treat this source review as a passing build or provider certification.

## Verified implementation

### Listing, filtering and page states

- Google Ads and Meta Ads list routes require an authenticated user and resolve the selected active account through the account-authorization helper.
- The list routes verify the requested account against the signed-in user's selected active account and connected provider connection.
- Google listing uses provider pagination; Meta listing uses cursor pagination.
- The page exposes platform, campaign, status, format, ad-group / ad-set and text-search filters. Hierarchy labels are also searchable.
- Pagination remains provider-specific, with Load more controls. Filters are applied to records currently loaded.
- Google Performance Max asset groups and linked assets remain represented separately as `PMAX_ASSET`; they are not presented as standard ad instances.
- Loading, empty, refresh, partial-provider failure, detail dialog and CSV export states are present.
- The page displays the active selected account identifier. The Create Ad modal does not switch accounts itself; users must change the selected account through the Provider page.

### Status, preview and insights APIs

The Ads router now registers:

- `POST /google/ads/:adId/status`
- `POST /meta/ads/:adId/status`
- `GET /meta/ads/:adId/preview`
- `GET /meta/ads/:adId/insights`

Google status changes verify that the ad resource is found under the selected customer and read the provider status back after mutation. Meta status changes use the account-scoped service with provider read-back. Meta preview and Insights calls validate the selected account; preview uses the account-scoped official preview service. Unsupported status values, placements, date presets and non-numeric provider ad IDs are rejected before provider mutations.

HTTP 5xx responses from the Ads router now return a stable generic message while detailed errors are logged server-side. Expected validation and authorization 4xx messages remain actionable.

### Create Ad flow

The Ads Management page now has a global `+ Create Ad` action and a guided edit → validate → review → confirm flow.

- Platform: Google Ads or Meta Ads.
- Account: shows the active selected account. Account switching remains on the Provider page.
- Campaign: loaded from the app's provider campaign lookup, rather than inferred only from ads already loaded on this page.
- Parent resource: Google Ad Groups and Meta Ad Sets are fetched from the existing selected-account hierarchy routes.
- Meta Page: selected from the existing Facebook Page identity lookup, restricted in the UI to Pages reporting the `ADVERTISE` task.

Supported creation formats:

- **Google:** Responsive Search Ad (RSA), 3–15 unique headlines up to 30 characters each, 2–4 unique descriptions up to 90 characters each, final URL and optional display paths.
- **Meta:** Single Image or Single Video, Page, primary text, headline, optional description, CTA, HTTPS destination, and either an HTTPS image URL / existing Meta image hash or a processed Meta Video ID plus HTTPS thumbnail URL.

The backend re-verifies the selected account and parent hierarchy before creation. Google Ad Groups are checked against the selected customer and campaign. Meta Ad Sets are checked against the requested campaign and its selected account. Validation-only is the default. Live creation requires `validateOnly: false`, `confirm: true` and an `Idempotency-Key`; created ads are left paused.

A persistent Mongoose `AdCreationRequest` record stores owner, provider, account, request fingerprint, idempotency key, campaign, parent resource, creative/ad IDs and reconciliation status. Google ambiguous outcomes are marked for reconciliation. Meta's Creative → Ad sequence records partial completion and blocks blind retries under the same key. The model declares the required unique idempotency index; confirm that the index is created in the deployment database before enabling live creation.

## Remaining release blockers / manual verification

### P0 — Run checks in a Git-capable environment

The following checks are still unexecuted:

1. `cd api && npm run typecheck`
2. `cd api && npm run test:ads-management`
3. Frontend lint and production build.
4. UI interaction verification for filters, pagination, modal validation, review, failure and success states.

A focused API script, `test:ads-management`, was added. Its tests include account authorization, status, preview, Insights, Google validate-only and idempotent creation, Meta validate-only and Creative/Ad creation replay, plus hierarchy filtering utility tests. These tests are source changes only until executed.

### P0 — Real provider test-account checks

Using dedicated authorized test accounts only, verify:

- Google and Meta list pagination and filters.
- Google and Meta pause/resume read-back.
- Meta official preview and Insights response.
- Google RSA provider validate-only and paused creation.
- Meta Single Image and Single Video validation, creative creation, paused Ad creation, and partial-failure reconciliation.
- Cross-account and wrong-parent requests are rejected.
- Duplicate requests replay or return a reconciliation conflict instead of creating a second provider object.

No real provider mutation was performed during this source review.

### P1 — Operational and UX follow-ups

- Verify the `ad_creation_requests` unique index is present in the deployment database before permitting live creation.
- The account displayed in the modal is the active selected account, not a free-form account picker. Account switching remains on the Provider page to preserve current account-binding rules.
- The global Create Ad action is implemented; dedicated quick-create actions on separate campaign/ad-group/ad-set rows are not present in the current Ads page layout.
- The selected Meta Page must also be accepted by the chosen Meta Ad Account. Meta remains the final authority during creative creation; provider test-account verification should confirm Page/ad-account compatibility.
- Summary cards still use selected account IDs as the primary account label; a friendly provider account name can be added as polish.
- The page's list filters and CSV export apply to loaded records, not every provider record beyond the current pagination cursor.

## Supported v1 scope and v1.1 candidates

**Current v1 creation scope:** Google RSA; Meta Single Image and Single Video using an existing image hash/HTTPS image URL or processed Meta Video ID. Existing campaigns and hierarchy only. No campaign or ad-set creation is performed by this flow.

**v1.1 candidates:** additional Meta formats (carousel/catalog), a media upload and video-processing pipeline, provider-supported ad editing/deletion, bulk actions, dedicated parent-row quick actions, saved views, advanced sorting and richer audit history.

## Workflow note

Workflow configuration was intentionally left untouched, per the instruction to skip workflow work. The branch's `.github/workflows/ads-management-api.yml` still requires a separate review against the repository's workflow policy; this Ads Management implementation does not claim that policy is satisfied.
