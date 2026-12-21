# Onboarding AI campaign draft - completion changelog

Scope: finish the existing onboarding "AI campaign draft" flow
(`POST /api/onboarding/runs/:runId/ai-campaign-draft`, `.../refine-section`,
`.../ai-creative`). The flow already has authentication, run ownership scoping, an atomic
generation lease, saved-draft reuse, and advertiser-only budgets. This change closes the
remaining cost and abuse gaps without changing generation, validation or the builder handoff.

## What changed (API only)
1. **Per-user daily allowance for real model calls.**
   - `utils/ai-usage-limits.ts`: new `consumeDailyAiQuota()`; `createDailyAiQuota()` now uses it.
   - `ai-campaign-setup/ai-draft-quota.ts`: `enforceAiDraftDailyQuota("generation" | "refinement", userId)`
     throws a 429 `AiCampaignDraftGenerationError`.
   - `routes/onboarding.routes.ts`: called **after the lease is claimed and right before the model
     call**, so a reused saved draft or template application never consumes quota, and the existing
     error handling releases the lease and returns the message to the UI.
   - Env: `AI_CAMPAIGN_DRAFT_DAILY_LIMIT` (default 10), `AI_CAMPAIGN_REFINEMENT_DAILY_LIMIT` (default 40).
2. **Per-user burst limiters** (Clerk user id instead of IP) for `ai-campaign-draft` (+ refine, 5/min)
   and `ai-creative` (4/min). Messages are unchanged.
3. **Website research cache for draft generation** (`evidence/cached-website-research.ts`, used in
   `blueprint-generation.service.ts`). Retrying after a model timeout/rate limit no longer re-crawls the
   website (per user, per URL, 60 min, only successful research). Refinement already reuses prior
   evidence unless the website URL changed, so it is unchanged.

## Not changed on purpose
- `blueprint-generation.service.ts` still calls Groq directly (strict schema, reasoning options,
  finish_reason handling). Moving it onto `ai/ai-model.adapter.ts` needs the adapter extended first and
  is a separate refactor.
- `ai-creative` has no daily cap: it is already limited to one creative per draft.

## Tests
- API `npm run test:ai-campaign-setup` (187) and `npm run test:campaign-template-personalization` (53) pass.
- New: `ai-draft-quota.test.ts`, `evidence/cached-website-research.test.ts`, and quota cases in
  `utils/ai-usage-limits.test.ts`.
- `tsc --noEmit`: 208 pre-existing errors before and after; none added.

## Env additions (add to `api/.env.example` if you keep one)
```
# AI_CAMPAIGN_DRAFT_DAILY_LIMIT=10
# AI_CAMPAIGN_REFINEMENT_DAILY_LIMIT=40
```
