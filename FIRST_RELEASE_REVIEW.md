# AdSyntra First Production Release Audit (`FIRST_RELEASE_REVIEW.md`)

**Date:** 2027-01-01  
**Scope:** End-to-end production readiness review across `frontend/`, `api/`, capability specs (`docs/ai-campaign-setup/provider-api-contract-audit-2026-12-18.md`, `docs/ai-data-governance.md`), configuration, and git hygiene.  
**Execution note:** TypeScript/ESLint/Next build/test commands could not run inside this snap-confined Linux shell (`node`/`npm` unavailable); all findings below were verified directly from source and git metadata.

---

## Executive Summary & Release Decision

**Status:** **NOT READY FOR PRODUCTION** until **P0** and high-risk **P1** items below are resolved.

The codebase has solid foundational patterns in several areas (AES-256-GCM credential encryption, fail-fast CORS configuration in `api/src/server.ts`, strict `ownerUserId` scoping in `AssetLibraryService`, atomic draft-consumption claims), **but contains multiple production-breaking P0 bugs and security/spec gaps**:
1. **Frontend API URL resolution breaks outside `localhost:5000`:** `frontend/src/lib/campaign-api.ts` reads server-only `BACKEND_API_URL` in browser code; `frontend/src/lib/api.ts` reads only `NEXT_PUBLIC_API_URL` (set to `""` in `frontend/.env.local.example`); `frontend/src/lib/onboarding-gate.ts` omits `BACKEND_API_URL`; `[provider]/[campaignId]/page.tsx` falls back to `http://localhost:5000`.
2. **Next.js hides TypeScript errors (`ignoreBuildErrors: true`) & serves duplicate test pages in `/dashboard`:** `frontend/next.config.ts:4-6` suppresses TS failures, masking broken imports in unused duplicate `frontend/src/app/dashboard/campaigns/new/campaign-creative-validator.ts` (`./interfaces`, `./type`) and missing property errors in `CampaignInsightsPanel.tsx:2160` (`item.evidenceIds`). Meanwhile `frontend/src/app/dashboard/test-pages/` (`page copy.tsx`, `page copy 2.tsx`, `page_v1.tsx`, `google-ads-test-campaign/`, `meta-ads-test-campaign/`) is tracked inside App Router `/dashboard`.
3. **Unauthenticated 100 MB memory DoS on asset upload & pre-auth mutation in `POST /api/campaigns`:** `api/src/routes/asset.routes.ts:1005-1009` buffers up to 100 MB in RAM via `multer.memoryStorage()` *before* calling `requireAuthenticatedUser`. `api/src/routes/campaign.routes.ts:3000-3009` runs `campaignAutoFix` *before* `getAuth(req)` (mutating `req.body` and returning `422` to unauthenticated callers).
4. **OAuth Account-Linking CSRF & Cross-Account Token Mixing:** `api/src/routes/provider-auth.routes.ts:575-714, 1092-1215` lacks a browser-bound `HttpOnly` cookie / PKCE verifier binding the initiating session to `/callback`, and reuses an old Google `refresh_token` if omitted even across switched Google identities.
5. **Broken Backend Campaign Paths & Double-Escaped Regexes:** `campaign.routes.ts:4106-4107, 3712-3713` overwrite `targetCpa` with `{ targetRoas: undefined }` because `optionalConfigNumber` returns `undefined` (compared with `!== null`); `onboarding-provisioning.routes.ts:124, 151, 157, 162` and `onboarding-creation-eligibility.routes.ts:94` have double-escaped regexes (`\\s`, `\\d`) that reject valid emails and numeric IDs; `campaign.routes.ts:10084` passes unnormalized Google `accountId` to `renameGoogleCampaign`.
6. **Spec-vs-Code Drift & Bypassed AI/Capability Gates:** `evaluateCampaignCreateGate` makes `GOOGLE_APP_LIVE_CREATION_ENABLED` unreachable (`PARTIAL` status + `"MULTI_CHANNEL"` vs `"APP"`), while `"ai-creative.image"` bypasses `executeAiTask` quotas/circuit-breaker/ledger completely.
7. **Repo Hygiene Release Blockers:** `api/storage/assets/**` (uploaded assets), `learning_API/`, and `frontend/src/app/dashboard/test-pages/**` are tracked in git; `.gitignore:1,4` has typo `Learnig_API/` and `# /api/storage/` commented out; `api/.env.example:98` contains a stray test email.

---

## P0 — Critical Blockers

### P0-1. Frontend API Base URL Mismatch & Hardcoded `localhost:5000` in Client Code
**Current branch source recheck — 1 Jan 2027: SOURCE-LEVEL FIXES PRESENT; runtime verification deferred.**

- `api.ts`, `campaign-api.ts`, `onboarding-gate.ts`, and the campaign detail page now use shared client/server API base URL resolvers. Client callers use `NEXT_PUBLIC_API_BASE_URL` / `NEXT_PUBLIC_API_URL`; server callers additionally prefer `BACKEND_API_URL`.
- `getCampaigns()` now propagates sanitized API/token failures as thrown errors instead of returning an `Error` object as a successful result. Raw Axios response bodies are no longer logged from this helper. Commit: [`8d50b7d`](https://github.com/pratikdevelop/adsyntra/commit/8d50b7d32645666b3572b45212efc6ef5c52c868).
- **Remaining verification:** deployed environment variable values and browser campaign list/detail requests have not been exercised. Do not mark runtime-ready based on source inspection alone.

- **Locations:**
  - `frontend/src/lib/api.ts:6-10` — Uses `${process.env.NEXT_PUBLIC_API_URL}${endpoint}` without checking `NEXT_PUBLIC_API_BASE_URL` or validating a non-empty base URL.
  - `frontend/src/lib/campaign-api.ts:55-64` — Runs in client components (`campaigns/page.tsx:1034`, `[provider]/[campaignId]/page.tsx:1640`) but reads server-only `process.env.BACKEND_API_URL || "http://localhost:5000"`. In the browser, `BACKEND_API_URL` is always `undefined`, forcing every campaign list/detail fetch to hit `http://localhost:5000` in production. Also `getAuthToken()` (`33-53`) returns an `Error` instance on catch instead of throwing, so `getCampaigns()` sends `axios.get(...)` with no `Authorization` header before returning `Error`.
  - `frontend/src/app/dashboard/campaigns/[provider]/[campaignId]/page.tsx:1600-1601` — Reads `NEXT_PUBLIC_API_URL || BACKEND_API_URL || "http://localhost:5000"` in a client component (omits `NEXT_PUBLIC_API_BASE_URL`).
  - `frontend/src/lib/onboarding-gate.ts:15-21` — Runs server-side in `DashboardLayout` but reads `NEXT_PUBLIC_API_URL || NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000"` (omits `BACKEND_API_URL`).
  - `frontend/.env.local.example:1-5` — Sets `NEXT_PUBLIC_API_URL=""` and omits `NEXT_PUBLIC_API_BASE_URL`, breaking every caller of `authenticatedApiRequest` (`/api/user-settings`, `/api/billing`, `/api/audiences`, `/api/conversions`, `/api/overview`, `/api/onboarding/status`, `/api/ai-decision-events`).
- **Fix Plan:** Centralize client vs server API base URL resolution helpers (`getClientApiBaseUrl` / `getServerApiBaseUrl`), update `api.ts`, `campaign-api.ts`, `[provider]/[campaignId]/page.tsx`, `onboarding-gate.ts`, and `frontend/.env.local.example`. Ensure `getCampaigns()` throws on token retrieval/API error instead of firing unauthenticated requests.

### P0-2. `next.config.ts` Suppresses TypeScript Errors (`ignoreBuildErrors: true`)
- **Locations:** `frontend/next.config.ts:4-6`; masked errors in `frontend/src/app/dashboard/campaigns/new/campaign-creative-validator.ts:2-12` (broken imports `./interfaces` and `./type`), `frontend/src/components/campaign-insights/CampaignInsightsPanel.tsx:2160` (`item.evidenceIds` absent from `Recommendation`), `frontend/src/validator/campaign-creative-validator.ts:708-715`, and `frontend/src/types/campaign-creation.type.ts:101-110`.
- **Fix Plan:** Remove unused broken duplicate files (`frontend/src/app/dashboard/campaigns/new/campaign-creative-validator.ts` and `campaign-capability-registry.ts` — confirmed zero imports across `frontend/src`), fix `CampaignInsightsPanel.tsx:2160` typing (`evidence?: { id: string }[]` or omit `item.evidenceIds`), and remove `typescript: { ignoreBuildErrors: true }` from `frontend/next.config.ts` (note: run `npx next typegen && npm exec tsc -- --noEmit` outside snap sandbox before tagging).

### P0-3. Pre-Auth Memory DoS in Asset Upload & Pre-Auth Mutation in Campaign Create
- **Locations:**
  - `api/src/routes/asset.routes.ts:1005-1011, 111-119` — `router.post("/upload", uploadSingleFile, ...)` buffers up to `MAX_UPLOAD_SIZE` (`100 MB`) into `multer.memoryStorage()` *before* `requireAuthenticatedUser(req, res)`. Also `getAuthenticatedUserId` (`143-147`) checks `getAuth(req).userId` without `auth.isAuthenticated`.
  - `api/src/routes/campaign.routes.ts:3000-3009` — `router.post("/", campaignAutoFix, ...)` executes `campaignAutoFix` before `getAuth(req)`, mutating unauthenticated request bodies and returning `422` instead of `401`. Also `campaign-autofix.ts:115-117` enforces `websiteUrl` even for Meta `INSTANT_FORM` / `MESSAGING` / `APP` / `existingPostId` drafts.
- **Fix Plan:** Move Clerk auth middleware/check *before* `uploadSingleFile` in `asset.routes.ts` and enforce `auth.isAuthenticated && auth.userId`; move auth middleware *before* `campaignAutoFix` in `campaign.routes.ts`, and guard `checkUrl` in `campaign-autofix.ts` so non-website destinations (`INSTANT_FORM`, `MESSAGING`, `APP`, `existingPostId`) are not overwritten/rejected.

### P0-4. Provider OAuth Account-Linking CSRF & Cross-Identity Refresh Token Mixing
**Status (1 Jan 2027): SOURCE-LEVEL MITIGATION COMMITTED; browser/runtime verification pending.**

- Added short-lived, state-specific HttpOnly browser-binding cookies for Google Ads, Meta Ads and the separate Google MCC OAuth flow. Callbacks validate and clear the cookie before consuming the one-time database-backed OAuth state.
- Production cookies use `SameSite=None; Secure`; the API allows credentialed CORS only for configured frontend origins, and the provider/onboarding OAuth-start requests opt into credentials.
- Google reauthorization now validates the returned Google Ads scope, stores the actual granted scopes, and requires a newly issued refresh token. It no longer falls back to a refresh token belonging to a previous Google identity. When Google omits a refresh token, the callback leaves the existing connection untouched and returns reauthorization guidance.
- **Not yet verified:** Browser callback behavior across the configured frontend/API domains and browsers, including browsers that block third-party cookies. No OAuth tests, typecheck or CI workflows were run in this pass per user instruction.

- **Locations:**
  - `api/src/routes/provider-auth.routes.ts:575-714, 1092-1215` — `/google/callback` and `/meta/callback` rely purely on DB state without binding the initiating browser session (`HttpOnly; SameSite=Lax` OAuth binding cookie), enabling attacker-initiated `authUrl` account-linking CSRF.
  - `api/src/routes/provider-auth.routes.ts:657-685` — Falls back to `existingConnection?.providers.googleAds.tokens?.refreshToken` if Google omits `refresh_token` even when `prompt=select_account` switched to a different Google identity, and calls `saveProviderTokens` without saving/checking granted Google Ads scopes.
- **Implementation:** See the source-level mitigation above. Keep the remaining browser/runtime verification open; do not treat the OAuth item as production-verified until the cookie round-trip has been checked in the deployed browser topology.

### P0-5. Broken Google Ads App / Demand Gen `biddingOptions`, Double-Escaped Regexes & Unnormalized Rename IDs
- **Locations:**
  - `api/src/routes/campaign.routes.ts:3712-3713, 4106-4107` — `optionalConfigNumber` returns `number | undefined`. Checking `targetRoas !== null` is ALWAYS true when `targetRoas` is `undefined`, overwriting `biddingOptions: { targetCpa }` with `{ targetRoas: undefined }` and breaking every Google App/Demand Gen `TARGET_CPA` campaign. (Also `4055-4064` checks `typeof === "object"` without `!== null`.)
  - `api/src/routes/onboarding-provisioning.routes.ts:124, 151, 157, 162` & `api/src/routes/onboarding-creation-eligibility.routes.ts:94` — Double-escaped regexes `/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/`, `/^\\d{5,32}$/`, `/^\\d+$/` reject valid emails, numeric Business Portfolio/Page IDs, and string Meta `account_status` codes.
  - `api/src/routes/campaign.routes.ts:10084` & `api/src/googleadsAPI/services/campaign.ts:551-554` — `POST /rename` passes unnormalized `externalAccountId` without `customers/` prefix to `renameGoogleCampaign`.
- **Fix Plan:** Fix `!== undefined && targetCpa !== null` (and null guard on `app_campaign_setting`), fix regexes in `onboarding-provisioning.routes.ts` & `onboarding-creation-eligibility.routes.ts` (single backslash), and normalize Google `customers/` prefix in `POST /rename` / `renameCampaign`.

### P0-6. Spec Drift & Broken Capability Gates (Google App `MULTI_CHANNEL` / Meta `CATALOG_TEMPLATE` / AI Image Bypass)
- **Spec vs Code Drift (`docs/ai-campaign-setup/provider-api-contract-audit-2026-12-18.md` & `docs/ai-data-governance.md`):**
  1. **Unreachable Google App Gate (`api/src/campaign-capabilities/campaign-capability.enforcement.ts:223-249, 253-305` vs `campaign-capability.data.ts:279,283`):** `googleAds.app` has `create.status: "PARTIAL"` and `providerCampaignType: "MULTI_CHANNEL"`, while `GOOGLE_APP_LIVE_CREATION_ENABLED` is nested inside `createStatus === "IMPLEMENTED_IN_SOURCE"` and checks `=== "APP"`. Live App creation is always blocked and `validateOnly` prints a Meta Video/Carousel warning.
  2. **Meta Matrix & `CATALOG_TEMPLATE` Bypass (`campaign-capability.enforcement.ts:270-280`, `meta-campaign-capability-matrix.ts:28-41, 70-78`, `campaign.routes.ts:5275-5311` vs Audit Doc `70,74-78`):** Audit doc specifies strict `Auction + Single Image` and 5 allowlisted combos; code adds opt-in flags for `CATALOG_TEMPLATE`, `SINGLE_VIDEO`, `CAROUSEL`, and `evaluateCampaignCreateGate` returns `allowed: true` for `CATALOG_TEMPLATE` when `META_CATALOG_LIVE_CREATION_ENABLED === "true"` without checking buyingType/objective/pageId/catalog. Also `campaign-capability.data.ts:396-399` lacks `LINK_CLICKS` under `OUTCOME_SALES`, causing `campaign-preflight.service.ts:102-107` to conflict with `campaign.routes.ts:5560`.
  3. **Meta `INSTANT_FORM` case bug (`campaign-capability.enforcement.ts:180`):** Checks `destinationType === "INSTANT_FORM"` without `.toUpperCase()`.
  4. **RESOLVED (2027-01-01) — AI Image Task Gateway Enforcement:** Pollinations image generation now runs through `executeExternalAiTask` in `api/src/services/ai-creative.service.ts`, with registered task quotas, burst limits, a provider circuit breaker, fail-closed quota-store checks, and metadata-only usage telemetry. Authenticated user IDs are passed from Studio and onboarding routes. Timeout recovery uses one identical-request replay and stops later storyboard frame requests after a persistent provider timeout. See commits `3ca4784`, `4b066244`, `83d1ee2` and `2e74e26`.
  5. **Google Status Drift (`campaign-capability.data.ts:204,237,283-286` vs Audit Doc `41-44`):** `demandGen` is `IMPLEMENTED_IN_SOURCE` (doc: Partial), `shopping` is `BLOCKED_EXTERNAL` (doc: Partial), `app` is `PARTIAL` (doc: Not implemented).
  6. **Onboarding Handoff Mapper Drift (`provider-draft.builder.ts:515,795,813,1208` & `provider-draft.handoff.ts:122,209-219,244-245,349-356` vs Audit Doc `122` & `campaign.routes.ts:3670,3971,4053,4158`):** Audit doc claims no mapper exists, while `handoff.ts` implements one with schema drift (`budget`/`assetGroups` vs `campaignBudget`/`assetGroup`; `profile_feed`/`profile_reels` placements rejected by `meta-campaign-prerequisites.service.ts:448-458`; `campaign-creation.ts:642-699` still lists `threads`, `whatsapp`, IG `explore`).
- **Fix Plan:** Fix `INSTANT_FORM` case normalization, remove Meta Video/Carousel misleading warning from non-Meta `PARTIAL` branches, fix `GOOGLE_APP_LIVE_CREATION_ENABLED` reachability (`APP` / `MULTI_CHANNEL`), enforce prerequisite checks even when `META_CATALOG_LIVE_CREATION_ENABLED=true`, and route Google create through `configurationValue` + `discoverGoogleAdsAccessReadiness` / `AdAccountModel` check. Document remaining architectural drifts (placement catalog consolidation and Audit Doc reconciliation) clearly.

### P0-7. Repo Hygiene & Production Route Exposure Blockers
- **Tracked Runtime/Scratch Files in Git:**
  - `frontend/src/app/dashboard/test-pages/` (`page copy.tsx`, `page copy 2.tsx`, `page_v1.tsx`, `test-pages/page_v1.tsx`, `google-ads-test-campaign/page.tsx`, `meta-ads-test-campaign/page.tsx`) — Live Next.js App Router pages reachable under `/dashboard/test-pages/*`.
  - `api/storage/assets/**` — Uploaded binary/JSON assets tracked directly in git.
  - `learning_API/` — Tracked in git because `.gitignore:1` has typo `Learnig_API/`.
  - `api/.env.example:98` — Contains stray email `checkonbardingaicamaigncreation@yopmail.com`.
- **Untracked Artifacts Present:** `api/.env`, `frontend/.env.local`, `learning_API/.env`, `*.patch`, `frontend/tsconfig.tsbuildinfo`.
- **Fix Plan:** Fix `.gitignore` (`learning_API/`, `/api/storage/assets/`, `tsconfig.tsbuildinfo`, `.env`, `.env.local`), remove the stray email from `api/.env.example`, remove clearly duplicate/stale App Router test scratch copies (`page copy.tsx`, `page copy 2.tsx`, `page_v1.tsx`, `test-pages/page_v1.tsx`), gate or remove `test-pages/*`, and list exact `git rm --cached` commands for `api/storage/assets/` and `learning_API/` (preserving local disk files).

---

## P1 — High-Priority Security, State, Proxy & Reliability Issues

### P1-1. Campaign Create & Retry Idempotency / Double-Submit / State Lock Bugs

**Current branch source recheck — 1 Jan 2027: PARTIALLY MITIGATED; focused idempotency review remains open. Do not use the historical line references below as current findings without rechecking the source.**

**Already present in current source:**
- Validate-only campaign requests no longer persist the idempotency key on the Campaign document.
- The campaign create path catches duplicate-key (E11000) races and returns a conflict rather than an unhandled 500.
- Google campaign creation verifies the requested Google account is active and owner-scoped; selected account lookups in the reviewed routes now include `status: "active"`.
- Campaign status and delete flows update both local provider status fields after provider success.
- Campaign Builder submission uses a synchronous shared `campaignSubmittingRef` guard, set before the first awaited token request; Campaign Insights mutation flows use dedicated in-flight refs and retain idempotency keys across retries.
- Meta Ad Set, Creative and Ad retries have conditional state claims, two-minute stale-lease recovery, existing-resource checks and terminal-state persistence. The read-only Ad reconciliation route releases its claim on no-match and on caught errors.

**Fixed in this pass:** Meta campaign rename, status, delete and paused-campaign configuration edits now fetch the provider campaign's `account_id` and compare it to the active AdSyntra account before any mutation. Missing ownership proof or a mismatch blocks the change with HTTP 409. This protects against a connected Meta token mutating a campaign from a different ad account. Commits: [2dd3443](https://github.com/pratikdevelop/adsyntra/commit/2dd34431223e547887d1225c182dc90ef9ef091c), [ab6f9aa](https://github.com/pratikdevelop/adsyntra/commit/ab6f9aa6de9105b71b8494dbd61bc345233edec8). Meta's official Campaign object reference identifies `account_id` as the ad account that owns the campaign. https://developers.facebook.com/docs/marketing-api/reference/adcampaigngroup/

**Still open for focused review:** confirm the intended retry/replay semantics after an ambiguous all-provider create outcome, and whether all create/recovery routes return the most specific validation error status. No test execution or runtime verification was performed in this pass per user instruction.

### P1-2. Leaked Debug UI, Internal IDs & Raw Backend Errors

**Current branch source recheck — 2 Jan 2027: SOURCE-LEVEL MITIGATIONS COMMITTED; broader API/runtime logging review remains open. The old line references and several claims below were stale.**

**Resolved or mitigated in current source:**
- `frontend/src/app/dashboard/campaigns/new/page.tsx` renders the raw campaign backend response only when `NODE_ENV !== "production"`. Raw provider resource IDs and endpoint paths in the recovery panel are now also development-only; advertiser-facing labels, statuses and recovery guidance remain visible.
- `frontend/src/components/campaign-insights/CampaignInsightsPanel.tsx` uses human-readable `Google Ads reporting` / `Meta Ads reporting` evidence labels. Provider recommendation resource identifiers are rendered only outside production.
- The frontend `/api/campaigns`, `/api/campaign-templates` and `/api/campaign-capabilities` proxies now return `Cache-Control: private, no-store` / `Pragma: no-cache` for success and error responses, map timeouts to 504, preserve only short safe 4xx messages, genericize 5xx messages, and do not return raw Axios response bodies. Their server logs record status/code/error type only. Malformed JSON in the campaign/template mutation proxies returns 400.
- `frontend/src/lib/api-proxy-response.ts` centralizes proxy response and error sanitization. The helper rejects token/secret/Bearer prefixes, Google/Meta account-resource patterns and raw URLs in user-facing messages.
- `api/src/campaign-capabilities/campaign-capability.enforcement.ts` now validates both camelCase `adSet` and snake_case `ad_set` when checking Meta registry optimization-goal options. Added a regression case for an invalid `ad_set.optimization_goal`; commits [`10c47e3`](https://github.com/pratikdevelop/adsyntra/commit/10c47e33362b9ea7dd471485d6362158d640ec76) and [`6e458b4`](https://github.com/pratikdevelop/adsyntra/commit/6e458b4d9cd39f30922c5264d0830463a5e98ea5). This closes a preflight validation bypass for alternate request casing; runtime tests remain intentionally skipped.
- `api/src/routes/campaign.routes.ts` now sanitizes provider exception text (long messages, token/secret patterns, provider resource names and raw URLs), removes raw provider-result console logging, and no longer includes raw provider error-detail objects in campaign create, retry, resume or provider-lookup responses. Internal details remain only where required to classify a known provider subcode or recover partial resource state.
- Conversion error responses no longer forward raw provider `details` objects. Google conversion-reporting logs no longer include customer IDs, GAQL query text or raw provider error payloads; metric failure messages are generic.
- Dashboard overview failures return generic, provider-specific guidance rather than raw exception messages. Google token-refresh and Google/Meta OAuth logs now retain only error name/status/code/request metadata, not raw exception objects or request URLs.
- Campaign Insights native recommendation resource names remain development-only. The recovery panel raw resource IDs and endpoint paths are now development-only as well.

**Source commits:**
- Frontend private proxy helper and proxy changes: [`22ecdd2`](https://github.com/pratikdevelop/adsyntra/commit/22ecdd2cb325d8a8e91f4588a2f04dbeb68334d5), [`85334b4`](https://github.com/pratikdevelop/adsyntra/commit/85334b4f52ef1d111818d8fd8e3ca8b19595d4c3), [`0b55231`](https://github.com/pratikdevelop/adsyntra/commit/0b552319f708c04b57d3328de7fdb84682d50970), [`29447bd`](https://github.com/pratikdevelop/adsyntra/commit/29447bd57d30f92018418be92b1d0d0c6ae8abe3).
- Campaign error sanitization and resource-detail removal: [`737597f`](https://github.com/pratikdevelop/adsyntra/commit/737597ff1d86264c08560521ab79d5ac2b0ae2eb), [`1c9f36b`](https://github.com/pratikdevelop/adsyntra/commit/1c9f36baf18c424924632d18004c1f6ff3727de4), [`a022c03`](https://github.com/pratikdevelop/adsyntra/commit/a022c0311a427842cf64623f1c5f793d4b6947dc), [`be740cc`](https://github.com/pratikdevelop/adsyntra/commit/be740ccfd80bc9400c7a66270e0a2e44a217f948).
- Conversion provider error handling: [`f1da9cc`](https://github.com/pratikdevelop/adsyntra/commit/f1da9cc7f469e5145a7ffc4184e1b40c312a976e), [`713d05b`](https://github.com/pratikdevelop/adsyntra/commit/713d05bb0620beca6d31c3bb0be1ac7709d44e0d).
- Campaign recovery UI raw ID/endpoint hiding: [`fcb33d4`](https://github.com/pratikdevelop/adsyntra/commit/fcb33d4b6ac1e3983d2d18b32e66aaa4659fc003).

**Important provider contract / residual risk:** Meta's `/oauth/access_token` exchanges in `provider-auth.routes.ts` still send the authorization code, app secret and long-lived token-exchange values as query parameters because that is how the current Meta token endpoint is invoked in this integration. The application no longer logs those full URLs or raw OAuth exceptions. Do not switch this endpoint to POST unless Meta documents and the integration verifies that contract. Reverse-proxy/platform access-log redaction for query strings is infrastructure-dependent and has not been verified.

**Still open:**
- The safe-proxy helper is wired into the campaign, campaign-template and campaign-capability frontend proxies, not every Next.js API route. Continue a route-by-route review of remaining billing, token, onboarding and provider proxies before claiming app-wide no-store/error sanitization.
- `billing.routes.ts` now returns caller-supplied generic fallback messages for caught provider/database exceptions and logs only the error type, not raw exception payloads or account IDs. Commit: [`c3c3a44`](https://github.com/pratikdevelop/adsyntra/commit/c3c3a4491046180b48fda9c396104c528c70e18a). Meta invoice account-ID normalization was rechecked: the route resolves the caller's owned account and passes its stored external ID to the provider service. Other billing error surfaces and platform log redaction still need separate review.
- Not every backend route has been exhaustively scanned for raw provider exception text or internal request diagnostics. Google/Meta provider-specific error codes may still be included intentionally where used for actionable recovery; verify each exposed field is a stable public contract and does not contain a secret or raw resource path.
- Upstream/platform logs outside application code, including query-string redaction for the Meta OAuth token exchange, require deployment-level verification.

**Verification state:** Changes were checked by rereading the current source through GitHub. No tests, TypeScript, ESLint, browser checks, CI, deployment or release steps were run per user instruction.
### P1-3. Next.js Error Boundaries, Route Protection & Broken Dashboard Landing Redirect

**Current branch source recheck — 1 Jan 2027: HISTORICAL FINDINGS MOSTLY RESOLVED; global search fixed in this pass.**

**Already present in current source:**
- `frontend/src/app/dashboard/error.tsx`, `frontend/src/app/global-error.tsx` and `frontend/src/app/not-found.tsx` exist and provide retry/recovery UI without showing raw error messages to users.
- `frontend/src/app/dashboard/layout.tsx` and `frontend/src/app/onboarding/layout.tsx` both call `auth.protect()`. The dashboard server layout also gates on completed onboarding state.
- Dashboard landing preference uses reactive state and waits for `/api/user-settings` before handling the initial `/dashboard` route; the old non-reactive-ref issue is no longer present.

**Fixed in this pass:** Global search no longer navigates to the missing `/dashboard/search` route. It now routes into the existing campaign list with a bounded `search` query; the campaign list reads that query on entry and listens for searches submitted while already mounted. The placeholder and accessible label now accurately say campaign search (audiences are not claimed as searchable). Commits: [f0212df](https://github.com/pratikdevelop/adsyntra/commit/f0212df81c2972718bb40baf8252ff925c3915ba), [3d0b72d](https://github.com/pratikdevelop/adsyntra/commit/3d0b72de2131b027fbef3f7c917f9101c520b119).

**Remaining:** Browser navigation/search behavior has not been runtime-verified. This section should remain pending until the campaign search interaction is exercised in the browser.

### P1-4. Onboarding State Transitions & AI Quota/Governance Bugs

**Current branch source recheck — 1 Jan 2027: SOURCE-LEVEL MITIGATION COMMITTED; operational verification deferred.** The historical line-level findings in this section were stale and have been replaced by current behavior.

**Resolved in current source / this pass:**
- Provider-draft asset uploads use the per-user AI limiter (`createPerUserAiLimiter`, 8/minute), not one shared office IP bucket. The onboarding AI creative router is mounted and has its own per-user `aiCreativeLimiter`.
- Onboarding transition and completion routes reject malformed/non-object bodies, terminal run transitions are guarded, and both the default generation and one-time retry leases are checked. Completion CAS excludes both fresh leases; exact expired generation/retry claims are marked failed after completion.
- Provider draft account resolution, edits, asset uploads and validation preflight now reject terminal/actively generating/consumed provider states. Partially consumed drafts can still resolve/preflight the remaining provider; consumed providers stay locked. Provider uploads re-read run state and selected account after the external upload before attaching the resource.
- AI text-task quota reads and increments now fail closed with a safe 503 if storage is unavailable. Onboarding draft generation/refinement quota helpers also fail closed. Global and per-task limits are checked before a provider call; quota-store exceptions do not reach the model provider.
- AI cache hits no longer erase previously accumulated estimated cost. AI gateway usage ledger owner keys and daily quota/rate-limit store owner keys now use keyed HMAC pseudonyms instead of unsalted SHA-256 hashes.
- AI creative generation from onboarding is rejected after handoff or provider provisioning/partial completion.

**Key source commits:**
- Onboarding provider locks and completion/lease guards: [`b19b2d8`](https://github.com/pratikdevelop/adsyntra/commit/b19b2d8de6b3dc1fef960df61bdb74ca02fc5c66), [`2b90a2f`](https://github.com/pratikdevelop/adsyntra/commit/2b90a2fd72468c038d593a77b3e52222bc7cc771), [`c687fef`](https://github.com/pratikdevelop/adsyntra/commit/c687fef495c887067dc1c74602746f7e5359d9a4), [`abeb7ea`](https://github.com/pratikdevelop/adsyntra/commit/abeb7ea5041f3fd8e77e96fbe307dc57b8fb7656), [`c404bd6`](https://github.com/pratikdevelop/adsyntra/commit/c404bd6145c627180d756f518d95861926f2670c).
- AI quota fail-closed, regression source tests, cost ledger and HMAC pseudonyms: [`b1f897a`](https://github.com/pratikdevelop/adsyntra/commit/b1f897ab7db0b0e6e2951c577de0ecf93c3c7a0c), [`0ab6086`](https://github.com/pratikdevelop/adsyntra/commit/0ab6086b68e08dfabd4925a5bb12ca5b7a60130b), [`fdf03bd`](https://github.com/pratikdevelop/adsyntra/commit/fdf03bd72833ca83d3ffe5153077187635f1f50a), [`deea5b3`](https://github.com/pratikdevelop/adsyntra/commit/deea5b3942d3f48d6d1438cd1acc0848f8894245), [`08d4529`](https://github.com/pratikdevelop/adsyntra/commit/08d4529cf81324a218d2b7da5e53557204785be9), [`e5c7214`](https://github.com/pratikdevelop/adsyntra/commit/e5c7214f12d68190ac4842124654b7b7ed9e465a), [`bbd1a6e`](https://github.com/pratikdevelop/adsyntra/commit/bbd1a6effd230ede8de374d8532e73762059041b), [`8356d53`](https://github.com/pratikdevelop/adsyntra/commit/8356d53b773cd008fe50d25d984b6653df90a22b).

**Residual items:**
- Quota checks plus global/task counters are separate operations rather than one atomic multi-counter reservation. Under concurrent requests the same available allowance can be observed by more than one request; a successful global increment may also remain charged if the task counter fails. A shared atomic reservation store is still required for strict multi-instance enforcement.
- The default quota store, AI task cache, burst limiter and usage ledger remain process-local in-memory stores. They are not shared across multiple API replicas and will reset on process restart. A production multi-instance deployment needs a shared Redis/Mongo-backed implementation and stable `AI_USAGE_HASH_SECRET` (or shared `CLERK_SECRET_KEY`) across instances.
- `purgeTemporaryAiDataForUser()` remains a deletion primitive for a future account-deletion workflow, not a self-service deletion endpoint. It must be called only after persistent account-owned records and assets are separately deleted/reconciled.
- `TRUST_PROXY=0` remains the safe default. Production must set the exact trusted proxy hop count for its hosting topology; changing this in source without verified infrastructure would be unsafe.
- Prose-level input-policy behavior and all downstream error surfaces still need a focused caller-level review; this pass did not claim that every AI caller presents policy-block errors identically.

**Verification state:** Source changes and regression test source were reviewed remotely. No tests, typecheck, ESLint, browser workflow, CI, deployment or release checks were run in this pass per user instruction. P1-4 is not marked runtime-verified.

## P2 — Medium Priority Consistency, Hardening & Code Cleanliness

**Current branch source recheck — 1 Jan 2027: HISTORICAL FINDINGS RECONCILED; several source fixes committed; residual concurrency/privacy work remains.**

1. **Meta API-version consistency — RESOLVED IN SOURCE.** `campaign-capability.registry.ts` reads `META_GRAPH_API_VERSION` and falls back to `META_ADS_API_VERSION`, matching `api/src/config/meta.ts`. Keep both consumers on the shared resolver contract.

2. **Provider connection secret handling — PARTIALLY MITIGATED.** `getUserConnection(userId, { includeTokens: false })` now avoids selecting/decrypting provider credentials for metadata-only routes (connections, billing, overview, onboarding discovery/completion, eligibility and provisioning snapshots). Token-refresh callers retain the default credential-enabled behavior. `saveProviderTokens` intentionally preserves expiry when omitted; the Google refresh caller supplies provider expiry or a short-lived fallback, so the historical stale-expiry claim is not a current confirmed defect. `selectProviderAccount` still uses two separate updates; the unique partial index preserves the one-selected-account invariant, but concurrent account switches can produce a duplicate-key failure/failed selection request. A transaction or robust retry/recovery path remains a P2 item.

3. **Google creative-pack URL validation — FIXED IN SOURCE.** `parseGooglePack` now parses `finalUrl` and optional `imageUrl` with `URL`, allows only HTTP(S), requires a hostname, rejects embedded username/password, rejects surrounding whitespace and preserves the 2,048-character bound. Invalid `http://`-prefixed strings can no longer pass by regex alone. Commit: [`75b9ae1`](https://github.com/pratikdevelop/adsyntra/commit/75b9ae10490be2d6c77a2a7d1350432f282818df).

4. **Creative capability and enum consistency — PARTIALLY MITIGATED.** Google App campaign frontend goal values now match the exact backend subtype allowlists: unsupported `WITHOUT_TARGET_CPA`, `TARGET_CONVERSION_COST` and `TOTAL_VALUE_WITHOUT_TARGET_ROAS` variants were removed/normalized; the engagement subtype now exposes only backend-supported goals. Search `IMPRESSION_SHARE` was added to the backend capability registry because the existing Search workflow supports `TARGET_IMPRESSION_SHARE`. Commits: [`ad428df`](https://github.com/pratikdevelop/adsyntra/commit/ad428df2044b121e50dc2cd9ddf99a48645d77d8), [`d8a6fd1`](https://github.com/pratikdevelop/adsyntra/commit/d8a6fd16742802603483c650b1e62bbb4d2dd0af), [`f57b6f4`](https://github.com/pratikdevelop/adsyntra/commit/f57b6f415c4694f14430eab0c35e833a942ae2be). Cross-requirement reuse of the same media asset is not globally blocked: the validator does reject duplicates inside ordered groups, but cross-slot reuse must only be prohibited where a provider-specific format contract says it is invalid. The old dead-code line references were not present in the reviewed validator block. Logo-specific roles remain separate in AI Creative Studio contracts; no active Campaign Builder capability requirement was confirmed to need them.

5. **Onboarding route protection and global search — RESOLVED IN SOURCE.** `frontend/src/app/onboarding/layout.tsx` and dashboard layouts call `auth.protect()`. Global search no longer links to the missing `/dashboard/search`; it routes into the existing searchable Campaigns list. See P1-3.

6. **AI governance and data lifecycle — PARTIALLY MITIGATED.** AI gateway usage-ledger keys and daily quota/rate-limit store keys now use keyed HMAC pseudonyms rather than unsalted SHA-256. The local AI cache, usage ledger, burst limiter and default quota store remain process-local; production multi-replica enforcement requires a shared store and consistent HMAC secret across instances. `purgeTemporaryAiDataForUser()` remains a building block for a future account-deletion lifecycle, not an exposed deletion endpoint. Prose-level secret/PII policy behavior and all downstream policy-block error surfaces still need a dedicated review; no claim of complete governance coverage is made.

**Verification state:** The above is based on remote source review and commits only. Tests, TypeScript, ESLint, browser workflows, CI, deployment and release were not run per user instruction.
