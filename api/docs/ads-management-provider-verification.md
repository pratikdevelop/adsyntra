# Ads Management provider verification checklist

These checks are for a dedicated test user and ad accounts the tester is explicitly authorized to manage. Do not run pause/resume tests against production campaigns or customer-owned accounts without written authorization.

## Account authorization

- [ ] Sign in as a user with no connected ad provider; confirm the Ads API returns an authentication/connection error and does not call Google or Meta.
- [ ] Connect a Google Ads test account, select it in AdSyntra, and confirm the list endpoint only queries that stored selected customer.
- [ ] Connect a Meta test account, select it in AdSyntra, and confirm the list endpoint only queries that stored selected account.
- [ ] Supply a different account ID in the request, including a second account accessible to the same provider token; confirm the route rejects it.
- [ ] Disconnect or revoke the selected provider connection; confirm account-scoped routes reject the stale connection.
- [ ] Try a resource ID known to belong to a different test account; confirm the provider-scoped lookup refuses to mutate or preview it.

## Listing, pagination and reporting

- [ ] For Google, compare campaign/ad-group/ad filters and each supported reporting period with the Google Ads UI.
- [ ] For Google, page through multiple result pages and confirm the next-page token is preserved without duplicate ads.
- [ ] Confirm Performance Max linked assets are labelled separately from standard ads and cannot receive standard ad pause/resume actions.
- [ ] For Meta, page through account ads and confirm the cursor is preserved.
- [ ] For Meta dynamic creatives containing image hashes, confirm resolved image URLs map to the expected creative assets; verify listing still succeeds when image lookup is denied.
- [ ] Generate each supported Meta placement preview for an authorized test ad.
- [ ] Compare Meta Insights date presets and returned currency/timezone with Ads Manager for the same ad.

## Guarded mutations

- [ ] Pause one authorized test ad after the UI confirmation step; verify the provider UI shows Paused.
- [ ] Resume the same test ad after confirmation; verify the provider UI shows Active/Enabled.
- [ ] Repeat a request for the already-current status and confirm the UI reports the verified state without duplicate records or unrelated campaign changes.
- [ ] Confirm an invalid status, missing account ID, malformed ad ID, or cross-account ad ID is rejected before any provider write.
- [ ] Confirm provider API errors are shown without claiming the mutation succeeded.

## Release verification

- [ ] Run `npm run test:ads-management` in `api/`.
- [ ] Run `npm run typecheck` and `npm run build` in `api/`.
- [ ] Run the frontend lint, typecheck/build and its focused Ads Management interaction tests after those tests are added.
- [ ] Record the tested provider account IDs in the internal test report only; never commit access tokens or credentials.
- [ ] Do not mark provider integration production-ready based only on mocked fixtures.
