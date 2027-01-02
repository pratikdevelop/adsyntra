# Ads Management Release Audit

**Audit date:** 2 January 2027  
**Repository:** `pratikdevelop/adsyntra`  
**Branch:** `feature/ads-management-page-upgrade`  
**Branch sync:** `main` is fully contained in this branch (0 commits behind, 11 commits ahead at audit time).  
**Scope:** Ads Management page and supporting Google Ads / Meta Ads listing, preview, lifecycle and ad-creation API paths.

## Executive assessment

**Not release-ready yet.** The branch contains a substantial listing and diagnostics implementation, selected-account authorization helpers, provider pagination, Performance Max asset handling, and provider creation service builders. However, the page and API contracts are not aligned: the UI calls ad-level status and Meta Insights endpoints that are not registered in the Ads router, and there is no Create Ad workflow in the page. Automated tests were not executed for this audit.

## What is present

- Google Ads and Meta Ads list routes require an authenticated user and resolve the selected active account through the account-authorization helper.
- The account list endpoints validate the requested account against the stored selected account and connected provider connection.
- Google listing supports campaign/ad-group/ad/status/type and provider reporting filters, with a next-page token.
- Meta account listing supports cursor pagination; the Meta service resolves dynamic creative image hashes when possible.
- Google Performance Max asset groups and linked assets are fetched separately from standard ads. The UI represents these as `PMAX_ASSET` records and does not present them as standard ad instances.
- The page has platform, campaign, format, status and text-search filters, refresh, per-provider load-more controls, summary cards, partial-provider loading via `Promise.allSettled`, an ad-detail dialog and CSV export.
- The detail dialog includes a confirmation step before attempting a pause/resume request.
- Provider creation building blocks already exist outside the Ads router:
  - Google `createGoogleAdsResponsiveSearchAd` validates RSA headlines/descriptions/final URL, defaults to validate-only, requires explicit confirmation for live creation, and creates the ad paused.
  - Meta `createMetaAdsAdCreative` and `createMetaAdsAd` support validated creative/ad creation with explicit confirmation and paused status.

## Release blockers

### P0 — Ads page mutations are not backed by matching Ads routes

The page calls:

- `POST /api/ads/google/ads/:adId/status`
- `POST /api/ads/meta/ads/:adId/status`
- `GET /api/ads/meta/ads/:adId/insights`

The current `api/src/routes/ads.routes.ts` snapshot registers only GET handlers. It does not register either status route or the Meta Insights route. As written, the UI's pause/resume and Meta Insights actions cannot complete through this router.

The Meta preview route is registered, but it calls `getMetaAdPreview` directly. The UI sends `accountId`, while the route does not validate that request account or call the account-scoped `getMetaAdPreviewForAccount` service. A preview must verify the ad belongs to the selected account before requesting it.

The integration test file already expects status, preview and Insights behavior, but its expected service imports/response shape do not match the current router implementation. These tests need to be reconciled with the actual API contract and executed.

### P0 — Create Ad is not implemented in the Ads Management page

- `frontend/src/app/dashboard/ads/page.tsx` contains no Create Ad button, create modal/form, review step or create handler.
- `api/src/routes/ads.routes.ts` has no ad-creation POST endpoint.
- Existing Google RSA and Meta creative/ad builders are not wired to an Ads Management route.
- The existing Meta helper in `api/src/metaadsAPI/services/ads.ts` that accepts an existing creative ID is not sufficient by itself for the requested Page + copy + headline + CTA + destination + media workflow.
- Before live creation, the route must validate the selected account and prove that the supplied campaign and ad group/ad set belong to that account and to one another. A client-supplied resource ID or matching account prefix alone is not enough.
- Creation must default to validate-only, require explicit confirmation for live provider calls, create ads paused, and handle partial Meta creative-created/ad-failed outcomes without suggesting that the ad was created.
- Durable server-side idempotency is not present in the Ads route contract. Client-side button disabling alone is not sufficient to claim duplicate-submission protection.

### P0 — Ads router type imports need correction

At the top of `api/src/routes/ads.routes.ts`, `MetaAdsServiceContext` and `ListMetaAdsInput` are imported from `metaadsAPI/services/ads.js`, which imports but does not export those types. The same names are then imported from `metaadsAPI/interfaces/ads.js`. Remove the invalid service-module type imports and keep the interface imports. Run API typecheck after the correction.

### P1 — Internal errors can be exposed to the browser

The shared `sendError` helper returns an exception's message even for HTTP 5xx responses. Detailed provider/internal errors should be logged server-side; return a stable generic 5xx message to the client. Preserve safe, actionable validation messages for expected 4xx responses.

### P1 — Hierarchy filters are incomplete

The page exposes campaign, format, status, platform and search filters, but no dedicated Google ad-group or Meta ad-set filter. The API has campaign-to-ad-group and campaign-to-ad-set lookup routes, but the page does not use those hierarchy lists as filters.

### P1 — Account labels and creation hierarchy UX

The summary cards show the selected account ID as the primary account label rather than a friendly account name. The page has no guided selection sequence for platform → connected account → existing campaign → Google ad group / Meta ad set.

## Loading, empty and pagination review

- Loading and refresh states are present.
- Empty state distinguishes a missing selected connection/account from a filtered/no-results state.
- Google and Meta provider requests are isolated with `Promise.allSettled`, allowing one provider to fail while the other still renders.
- Pagination is provider-specific and exposed through Load more controls.
- Filters operate on records currently loaded; labels such as “All campaigns (loaded)” communicate that limitation.
- Provider API errors are currently surfaced from response messages. Server-side 5xx sanitization is needed before release.

## Tests and verification status

**Not executed in this environment.** This is a source inspection of the GitHub branch, not a local build or provider certification.

- API test files exist for listing/account authorization and provider services.
- `api/package.json` does not currently define a `test:ads-management` script, so the focused tests are not exposed through the documented command.
- The route integration tests assert endpoints that the current router does not register. Treat the route suite as unverified until the handlers and test fixtures are reconciled.
- No real Google Ads or Meta Ads test account mutation was performed.
- Run API typecheck/build and focused tests, frontend lint/build and UI interaction tests after implementation.
- Verify list, preview, pause/resume and create using dedicated authorized test accounts only. Never test mutations against production/customer-owned campaigns without explicit authorization.

## Suggested v1 scope

1. Align the Ads router with the status, preview and Insights calls already made by the page, with account/resource ownership verification and safe error mapping.
2. Add a guarded Create Ad flow for Google RSA and supported Meta creative formats, reusing the existing provider creation builders rather than duplicating provider payload logic.
3. Add platform/account/campaign/ad group or ad set selection, inline provider-specific validation, counters, a review step and a confirmation-gated live request.
4. Add durable idempotency and partial-failure handling before treating live creation as release-ready.
5. Add hierarchy filters and friendlier selected-account labels.
6. Run automated checks and complete provider test-account verification.

## v1.1 candidates

Bulk operations, ad editing/deletion where provider-supported, saved views, advanced sorting, richer audit history, further creative formats and fully guided video upload/processing should follow only after the core v1 flows are verified.

## Workflow note

The branch contains `.github/workflows/ads-management-api.yml` with push and pull-request triggers. Workflow changes were intentionally excluded from this Ads Management work, per the instruction to skip workflow work; this audit does not claim the repository-wide workflow policy is satisfied.
