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
- **Frontend UI & Proxy Routes:**
  - `frontend/src/app/dashboard/campaigns/new/page.tsx:27794-27803` — Always renders `<details>View raw backend response` (`JSON.stringify(liveApiResponse)`) in production.
  - `frontend/src/components/campaign-insights/CampaignInsightsPanel.tsx:1697, 2104-2106, 2329-2363` — Exposes internal API endpoint/version, raw Google Ads `resourceName` / `adGroupResourceName` paths, and internal `evidence.source` IDs.
  - `frontend/src/app/api/campaigns/route.ts:26-30` — Logs Clerk JWT token metadata (`tokenGenerated`, `tokenStartsWithBearer`, `jwtParts`) on every `GET`; `POST` (`111`) lacks JSON-parse `400` handling and `timeout` (`44, 116`); `GET` (`61`) and `/api/token` (`6-33`), `/api/campaign-capabilities` (`36`), `/api/campaign-templates` (`36, 100`) omit `Cache-Control: private, no-store`; `/api/token:41-44`, `/api/campaign-capabilities:51`, `/api/campaign-templates:51,120`, `/api/campaigns:148-156` leak raw `error.message` on `500`.
  - `frontend/src/app/api/onboarding/business-profile/route.ts:69, 120` — `PATCH` and `POST` call `request.json()` without `try/catch`, returning `500` instead of `400` on invalid JSON.
- **Backend Raw Errors & Secret/Token Handling:**
  - `api/src/routes/billing.routes.ts:55-60` (`safeErrorMessage` returns raw `error.message` for any `Error`), `436-444` (Meta invoice download allows optional `act_` in regex `436` then fails DB lookup when `act_` is absent).
  - `api/src/routes/conversions.routes.ts:137, 420` (`Response` type shadowing), `203, 407, 444, 515-526` (leaks raw upstream provider payloads & `500` messages), `660-663` (does not destroy client request on 1 MB cap), `806-813` (pixel pagination capped at 100).
  - `api/src/routes/provider-auth.routes.ts:928, 952-953, 980, 1026` (Meta tokens/secrets in query strings), `1268-1276` (leaks raw `500` `error.message`).
  - `api/src/utils/provider-token.utils.ts:156-162` (logs raw `GaxiosError` which can carry `client_secret`/`refresh_token`; line `92`/`167` breaks `metaAds` when `forceRefresh: true`).
  - `api/src/routes/campaign.routes.ts` (`2989, 7139, 8160, 8369, 8985, 9254, 10195, 10454, 10656, 10757`) & `api/src/routes/onboarding.routes.ts:2765` — Return raw `error.message` on `500`.

### P1-3. Next.js Error Boundaries, Route Protection & Broken Dashboard Landing Redirect

**Current branch source recheck — 1 Jan 2027: HISTORICAL FINDINGS MOSTLY RESOLVED; global search fixed in this pass.**

**Already present in current source:**
- `frontend/src/app/dashboard/error.tsx`, `frontend/src/app/global-error.tsx` and `frontend/src/app/not-found.tsx` exist and provide retry/recovery UI without showing raw error messages to users.
- `frontend/src/app/dashboard/layout.tsx` and `frontend/src/app/onboarding/layout.tsx` both call `auth.protect()`. The dashboard server layout also gates on completed onboarding state.
- Dashboard landing preference uses reactive state and waits for `/api/user-settings` before handling the initial `/dashboard` route; the old non-reactive-ref issue is no longer present.

**Fixed in this pass:** Global search no longer navigates to the missing `/dashboard/search` route. It now routes into the existing campaign list with a bounded `search` query; the campaign list reads that query on entry and listens for searches submitted while already mounted. The placeholder and accessible label now accurately say campaign search (audiences are not claimed as searchable). Commits: [f0212df](https://github.com/pratikdevelop/adsyntra/commit/f0212df81c2972718bb40baf8252ff925c3915ba), [3d0b72d](https://github.com/pratikdevelop/adsyntra/commit/3d0b72de2131b027fbef3f7c917f9101c520b119).

**Remaining:** Browser navigation/search behavior has not been runtime-verified. This section should remain pending until the campaign search interaction is exercised in the browser.

### P1-4. Onboarding State Transitions & AI Quota/Governance Bugs
- **Locations:**
  - `api/src/routes/onboarding.routes.ts:98-107` (`providerDraftAssetUploadLimiter` uses IP-based `rateLimit` instead of per-user limiter), `2847-2965` (`advance-to-connections` & `complete` do not guard against `completed`/`failed`/`blocked` runs; `2857, 2886` use `Object.keys(req.body)` allowing arrays/primitives; `2941-2956` leaves `aiCampaignDraftRetry` at `"GENERATING"`), `1376-1447` (omits `aiCampaignDraftGeneration.status === "GENERATING"` check), `2234-2771` (provider draft endpoints don't block mutations after completion or during active AI generation/consumption).
  - `api/src/ai/ai-gateway.ts:483-537, 280-282, 610-614` & `api/src/utils/ai-usage-limits.ts:144-147, 185-188` — `enforceTaskQuotas` deducts `"ai-global"` quota before checking `"ai-task:<id>"`; `consumeDailyAiQuota`/`checkDailyAiQuota` fail open on store errors; cache hits wipe `estimatedCostUsd` in ledger; `AiInputPolicyViolation` is converted to `PROVIDER_ERROR` and swallowed by callers (`campaign-insights.ai.ts:1461-1464`, `campaign-template-recommendation.service.ts:257-259`).
  - `api/src/ai/ai-data-retention.ts:23-39` — `purgeTemporaryAiDataForUser` has no HTTP deletion/purge route.
  - `api/src/server.ts:105-109, 204-205` — `TRUST_PROXY` defaults to `0` (dangerous behind reverse proxy without explicit config), and `/api/onboarding` lacks AI limiter coverage on `onboardingAiCreativeRouter`.

---

## P2 — Medium Priority Consistency, Hardening & Code Cleanliness

1. **`api/src/campaign-capabilities/campaign-capability.registry.ts:16-19`:** `resolveMetaApiVersion` reads `META_GRAPH_API_VERSION` without `META_ADS_API_VERSION` fallback (`api/src/config/meta.ts:58-61`).
2. **`api/src/utils/connection-storage.utils.ts:262, 366-374, 577-603`:** `getUserConnection` decrypts secrets unconditionally for metadata-only callers; `saveProviderTokens` can retain a prior connection's expired `expiresAt` when a new exchange omits `expiryDate`; `selectProviderAccount` non-atomic two-step update can race with unique partial index `one_selected_account_per_provider_per_user`.
3. **`api/src/routes/asset.routes.ts:434-475`:** `googlePack.finalUrl` does not validate `https?://` or field bounds.
4. **`frontend/src/validator/campaign-creative-validator.ts` & `frontend/src/constants/campaign-creation.constant.ts`:** Duplicate `assetId` not rejected across Carousel/PMax/Display slots; dead empty `if` block (`708-715`); missing `SQUARE_LOGO`/`LANDSCAPE_LOGO` in `CreativeAssetRole`; frontend Google performance/App goal constants drift from backend registry.
5. **`frontend/src/app/onboarding/layout.tsx` & `/dashboard/search`:** Missing `/onboarding` server auth layout / search destination page (or removal/disable of broken search navigation).
6. **AI Governance Hardening (`api/src/ai/ai-data-governance.ts`, `ai-model.adapter.ts`):** Process-local in-memory rate/ledger/cache stores, unsalted SHA-256 user hashing, prose secret/PII bypasses, DI `generateJson` test seams bypassing `executeAiTask`, and workspace isolation (`docs/ai-data-governance.md:65-87`).
