# AI campaign creation - Slice 1 (hardening) changelog

Scope: harden the AI features already on the Template Finder (business personalization
suggestions, AI keyword assistance, AI template re-ranking). No new user-facing AI
feature was added in this slice, and nothing here creates or changes provider campaigns.

## Backend (`api/`)
- `src/ai/ai-model.adapter.ts` - single adapter for every text/JSON model call (JSON mode,
  timeout, typed errors `NOT_CONFIGURED | TIMEOUT | PROVIDER_ERROR | EMPTY | INVALID_JSON`,
  optional `AI_TEXT_MODEL` override). Recommendation, personalization and keyword services
  now use it with unchanged prompts, temperatures, token limits and timeouts.
- `src/utils/ai-usage-limits.ts` - burst limiter keyed by Clerk user id (falls back to the
  IPv6-safe IP key) and a per-user daily quota behind a swappable `AiUsageStore`.
  Both AI endpoints use them. Env: `AI_PERSONALIZATION_DAILY_LIMIT` (30),
  `AI_KEYWORD_ASSISTANCE_DAILY_LIMIT` (60).
- `src/ai-campaign-setup/evidence/business-evidence.ts` - profile/website evidence builders
  extracted from the personalization service so the later "Create with AI" flow can reuse them.
- `src/ai-campaign-setup/evidence/website-evidence-cache.ts` - per-user, per-URL cache of
  extracted website evidence (60 min, LRU, only COMPLETE/PARTIAL results). "Analyze again"
  no longer re-crawls the site. Env: `AI_WEBSITE_EVIDENCE_TTL_MS`.
- `campaign-template-recommendation.service.ts` - 60 s memo of the model's ranking keyed by a
  hash of the advertiser facts and candidate ids; the output is still validated every time.
- Routes map adapter outcomes: not configured -> 503, timeout -> 504, validation/provider -> 502.
- Fixed three imports that pointed at `../../../../AdSyntra_AI_Campaign_Setup_Phase2/...`
  (outside the repository) in `website-research/*` and `capability.resolver.test.ts`.

## Frontend (`frontend/`)
- Template Finder: free-text edits wait 700 ms before refreshing templates (filters stay at
  250 ms), so typing no longer fires many AI re-rank requests.
- Template Finder: AI analysis runs automatically once when a saved business profile has a
  website or description (suggestions are only shown, never auto-applied; once per browser
  session per profile; automatic failures are silent). Status chips are colour-coded.
- Provenance: values accepted from an AI suggestion are recorded in
  `personalization.provenance` (additive, backward compatible; handoff versions unchanged),
  survive the template handoff, and are shown in the builder by
  `CampaignTemplatePersonalizationProvenance`. Values the user rewrote show "Edited by you";
  values typed from scratch carry no AI provenance.

## Tests added
- API: `npm run test:campaign-template-personalization` (42 tests: adapter, limits, cache,
  validation, service, routes, re-rank memo). Included in `test:campaign-template-backlog`.
- Frontend: `npm run test:templates:provenance` (4 tests). Included in the backlog script.

## Known issues not caused by this slice
- API `campaign-template.service.test.ts` "creative format catalog is provider- and
  placement-aware" fails on the unmodified branch.
- Frontend `template-platform-selection.test.mjs` "flat copy and provider settings cannot
  leak into an added manual branch" fails on the unmodified branch.
- `tsc --noEmit` reports 197 (api) and 396 (frontend) errors on the unmodified branch; this
  slice adds none (counts unchanged). Full typecheck/build remain deferred as before.
