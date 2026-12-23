# Unified Ads Platform Production Runbook

## Campaign type feature flags

- `GOOGLE_DEMAND_GEN_LIVE_CREATION_ENABLED=false`: enable live Google Demand Gen only after validate-only preflight and explicit confirmation.
- `GOOGLE_APP_LIVE_CREATION_ENABLED=false`: enable live Google App campaigns only after account/app eligibility QA.
- `META_CATALOG_LIVE_CREATION_ENABLED=false`: enable Meta Catalog Dynamic Product Ads only for the gated Catalog workflow.
- `META_VIDEO_LIVE_CREATION_ENABLED=false`: enable only after video upload, processing and placement QA.
- `META_CAROUSEL_LIVE_CREATION_ENABLED=false`: enable only after ordered-card payload and placement QA.
- Demand Gen and App workflows create resources with `PAUSED` status. Activation is a separate spend-confirmed action.

## AI limits

- `AI_TEXT_MODEL`: optional Groq text-model override; defaults to `GROQ_TEXT_MODEL` (which defaults to `openai/gpt-oss-120b`).
- `AI_MAX_CONCURRENT_MODEL_CALLS=2`: maximum in-process model calls per API instance.
- `AI_MODEL_QUEUE_MAX_WAIT_MS=15000`: maximum queued wait before returning HTTP 503.
- `AI_CAMPAIGN_DRAFT_DAILY_LIMIT=10`: successful AI draft generations per advertiser per UTC day.
- `AI_CAMPAIGN_REFINEMENT_DAILY_LIMIT=40`: successful section refinements per advertiser per UTC day.
- `AI_PERSONALIZATION_DAILY_LIMIT=30`: daily AI business-analysis requests per user.
- `AI_KEYWORD_ASSISTANCE_DAILY_LIMIT=60`: daily AI keyword-assistance requests per user.
- `AI_WEBSITE_EVIDENCE_TTL_MS=3600000`: extracted website-evidence cache lifetime in milliseconds; `0` disables caching.
- Provider 429 responses are surfaced with `Retry-After` and do not charge the daily quota unless a valid result was saved.

## Groq tier operations

- Keep completion budgets conservative and do not exceed the provider TPM tier.
- On repeated 429 responses, reduce concurrency, lower completion reserves, or move to a higher Groq tier.
- The structured model log contains request ID, hashed advertiser ID, model, feature, latency, token usage and finish reason. It never logs prompts or PII.

## Disable a campaign type quickly

Set the relevant live-creation flag to `false`, restart the API, and confirm preflight still returns validate-only status. Google Shopping remains externally blocked; Hotel, Classic Video and Meta Reservation are not live-create workflows.

## Partial creation

Campaign documents record provider resource names and failed/partial resource state. Do not retry a live mutation with a reused logical campaign unless the `Idempotency-Key` matches and the existing result is returned. Reconcile provider resources before retrying.

## Onboarding gate (resume unfinished signups)

A user whose signup succeeded but whose onboarding failed or was abandoned (network error, closed tab) is sent back to onboarding on the next login instead of landing on an empty dashboard.

- `GET /api/onboarding/status` returns `COMPLETE`, `IN_PROGRESS` (with a `resume.path`) or `NOT_STARTED`. The dashboard layout (`frontend/src/app/dashboard/layout.tsx`) calls it on each full page load and redirects to `/onboarding` unless the state is `COMPLETE`.
- `COMPLETE` when the user has a `completed` or `partially_completed` onboarding run, has any campaign, or (with no onboarding runs at all) has a connected ad account. This keeps accounts that pre-date onboarding working.
- If the status check itself fails (API down, timeout), the dashboard shows a "Try again" screen. It never lets an unfinished account through and never redirects a finished one.
- `failed`/`blocked` runs cannot be resumed; the user starts a new run from the welcome screen.
- Switch the guard off immediately with `ONBOARDING_ENFORCEMENT_ENABLED=false` (restart the API). Default is enabled. Add this variable to `api/.env.example` if you keep one.
