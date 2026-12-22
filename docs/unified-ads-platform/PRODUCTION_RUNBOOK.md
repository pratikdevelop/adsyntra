# Unified Ads Platform Production Runbook

## Campaign type feature flags

- `GOOGLE_DEMAND_GEN_LIVE_CREATION_ENABLED=false`: enable live Google Demand Gen only after validate-only preflight and explicit confirmation.
- `GOOGLE_APP_LIVE_CREATION_ENABLED=false`: enable live Google App campaigns only after account/app eligibility QA.
- `META_CATALOG_LIVE_CREATION_ENABLED=false`: enable Meta Catalog Dynamic Product Ads only for the gated Catalog workflow.
- Demand Gen and App workflows create resources with `PAUSED` status. Activation is a separate spend-confirmed action.

## AI limits

- `AI_TEXT_MODEL`: Groq text model used by blueprint, refinement and creative copy generation.
- `AI_MAX_CONCURRENT_MODEL_CALLS=2`: maximum in-process model calls per API instance.
- `AI_CAMPAIGN_DRAFT_DAILY_LIMIT=10`: successful AI draft generations per advertiser per UTC day.
- `AI_CAMPAIGN_REFINEMENT_DAILY_LIMIT=40`: successful section refinements per advertiser per UTC day.
- Provider 429 responses are surfaced with `Retry-After` and do not charge the daily quota unless a valid result was saved.

## Groq tier operations

- Keep completion budgets conservative and do not exceed the provider TPM tier.
- On repeated 429 responses, reduce concurrency, lower completion reserves, or move to a higher Groq tier.
- The structured model log contains request ID, hashed advertiser ID, model, feature, latency, token usage and finish reason. It never logs prompts or PII.

## Disable a campaign type quickly

Set the relevant live-creation flag to `false`, restart the API, and confirm preflight still returns validate-only status. Google Shopping remains externally blocked; Hotel, Classic Video and Meta Reservation are not live-create workflows.

## Partial creation

Campaign documents record provider resource names and failed/partial resource state. Do not retry a live mutation with a reused logical campaign unless the `Idempotency-Key` matches and the existing result is returned. Reconcile provider resources before retrying.
