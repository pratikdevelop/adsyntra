# AI-Powered Automated Campaign Setup — Architecture & Implementation Specification

**Status:** AI-02A CONTRACT/VALIDATION, AI-02B SECURE WEBSITE RESEARCH FOUNDATION, AND INITIAL AI-02D CAPABILITY RESOLVER IMPLEMENTED IN SOURCE — NOT YET DEPLOYED  
**Version:** 1.0.0  
**Updated:** 30 November 2026  
**Scope:** Google Ads + Meta Ads; current AdSyntra single-user MVP scope remains unchanged.

## 1. Product decision

Add **Create with AI** as the primary guided entry point to campaign creation. Keep the existing manual Campaign Builder fully available as a fallback and as the editor used to correct AI output. Do not replace the provider-native campaign creation services or the Campaign Capability Registry.

The new AI flow is a **research-and-draft assistant**, not an autonomous ad-spend agent. It researches the public business information supplied by the user, creates a structured business-level campaign blueprint, and maps that blueprint into the existing campaign wizard. The model must never call Google Ads or Meta mutations, choose account-owned IDs, override the capability registry, invent a budget, or activate campaigns on its own.

**Default launch safety:** all created Google and Meta resources remain `PAUSED`, consistent with the existing project rule. The review screen can offer a separate, explicit activation action after campaign creation. Activation must show the selected accounts, budget, currency, target geography, conversion setup and provider result, and require a final spend-approval confirmation.

## 2. What exists in the uploaded project vs. what is new

- `frontend/src/app/dashboard/ai-creation/page.tsx` is the existing **AI Creative Studio**. It generates creative copy/media and campaign-aware creative assets; it is not a business research or campaign strategy workflow.
- `api/src/routes/ai-creative.routes.ts` and `api/src/services/ai-creative.service.ts` implement the existing creative-generation route/service. Reuse its Clerk authentication conventions and relevant creative-generation contracts where appropriate, but do not overload this route with campaign research orchestration.
- `api/src/campaign-capabilities/` is the authoritative capability registry foundation. It must remain the source of truth for supported campaign types, objectives, optimization goals, bidding choices and feature support.
- `api/src/models/campaign.model.ts` stores the persisted cross-provider campaign and provider-native configuration. The AI blueprint is an earlier draft artifact and should not be mistaken for a provider-created Campaign.
- The project contains OpenAI/Groq-related dependencies/configuration, but the current AI Creative flow is specifically wired to its own generation providers. Do not assume that the configured creative model supports strict JSON Schema output, website research, or tool calling. Add a separate AI-provider adapter and verify model features before choosing the production model.

**Source-snapshot note:** the uploaded application ZIP did not contain the Phase 1 AI contract/resolver prepared in the previous delivery. The current implementation bundle therefore merges that Phase 1 foundation with the Phase 2 research module. The original application ZIP still has no campaign-setup job, model worker, HTTP orchestration route or review-to-campaign mapping route.

## 3. End-to-end user journey

### Step 1 — Minimal Business Intake

Route proposal: `/dashboard/campaigns/ai-setup` (or a nested route under `/dashboard/campaigns/new`). Add a **Create with AI** entry action to the current campaign creation entry screen.

Required user fields:
- Business name.
- Website URL (optional; never make it mandatory).
- Industry (user-entered or selected from suggestions; allow `Not sure`).
- Primary goal: Sales, Leads, Website Traffic, Awareness, Engagement or App Installs.

Context already available to AdSyntra may be added server-side: connected providers, selected/active account IDs, account currency/timezone, and current API/capability registry versions. Do not expose provider tokens to the model. Ask the user to choose providers only where connected accounts do not make the choice unambiguous; do not silently choose an unconnected provider.

Optional clarifications after intake (only when needed): products/services, target locations, budget/currency, conversion goal, app/store URL, product catalog/feed, or lead destination. Do not make the first screen a long questionnaire.

### Step 2 — Autonomous AI Research

1. Frontend obtains a Clerk token and calls `POST /api/ai-campaign-setup/jobs` with intake, selected providers (if any), and an idempotency key.
2. The route authenticates the caller, validates and normalizes the intake, records a user-owned job, and returns `202 Accepted` with `jobId` and status URL.
3. A background worker fetches a bounded set of public pages from the supplied domain: home page, robots policy, sitemap (bounded), About, relevant product/service pages, pricing, FAQ and contact/service-area pages where discoverable.
4. Extract visible text, title/meta tags, headings, canonical URLs and public Product/Service JSON-LD. Store concise source evidence (URL, title, retrieval time, extracted fact summary); do not feed raw page HTML wholesale to the model.
5. Optional discovery/search enrichment can find public brand pages or missing business context. It must use a licensed/search API adapter and preserve source URLs. Do not scrape search-result pages directly or represent unverified third-party claims as business facts.
6. Research extraction produces a normalized evidence-backed business profile. Strategy generation is a separate model call using the intake, evidence summaries, allowed campaign choices and current registry snapshot.
7. Model output is parsed against the versioned schema, validated with server-side runtime validation and business rules, then passed to the deterministic capability resolver.
8. Job status is updated to `READY_FOR_REVIEW`, `NEEDS_USER_INPUT`, `INSUFFICIENT_EVIDENCE` or `FAILED`. The frontend polls/SSE-subscribes to progress and displays useful stages, not internal model reasoning.

### Step 3 — Auto-Configuration

The backend maps business-level recommendations into an AdSyntra campaign draft using deterministic code:

- Map the business goal and recommendation into a supported Google campaign type / Meta objective using the current Campaign Capability Registry.
- Resolve exact bidding strategy, optimization goal, billing event, conversion selection, placements, campaign subtype and creative format from registry options and provider-specific lookup results. Do not let the model invent provider enum combinations.
- Resolve Page, Pixel, Custom Conversion, Instant Form, application, Catalog/Product Set, Merchant Center and other resource IDs only through existing authenticated account-scoped lookup services. Model output contains no provider resource IDs.
- Currency, timezone and account-specific settings come from the selected account. Daily budget remains unset unless the user explicitly supplied it. Do not infer spend from website content, industry or company size.
- Geo targeting is only prefilled when the location is supported by user input or explicit business evidence. Otherwise keep it unset and ask for confirmation. Do not infer age, gender, ethnicity, religion, health status, political views or other sensitive/protected traits.
- Fill copy, tone, messaging angles, keyword/audience themes and creative directions from the AI blueprint. Existing campaign validation remains authoritative for text limits, format requirements, creative asset ownership and destination rules.
- Each field in the review UI should show provenance: `User provided`, `Website evidence`, `AI suggestion`, `Account lookup` or `Needs confirmation`.

The blueprint-to-builder mapper should emit the same internal form state/request shape that the current Campaign Builder expects. It must not construct Google Ads or Meta API request bodies directly.

### Step 4 — Review & Launch

The review screen presents a single editable overview with expandable sections:
1. Business summary and research sources.
2. Goal and recommended platform mix.
3. Campaign type/objective and optimization approach per provider.
4. Budget, account currency and schedule.
5. Geography, language and audience suggestions.
6. Conversion event and account-owned tracking resources.
7. Ad copy, CTA, landing page and creative/asset requirements.
8. Warnings, confidence and unresolved questions.

Users can edit any field and return to the full manual Campaign Builder. AI suggestions are marked as suggestions until accepted. Missing required values block create; warnings do not silently turn into defaults.

**Create campaigns** submits the reviewed draft into the existing provider creation orchestration. Keep initial resources `PAUSED`. Provider results are independent: one provider can succeed while another fails. Persist each successful resource immediately, surface partial success, and retry only after provider-state reconciliation/idempotency checks. A separate **Activate** action requests explicit final spend approval and uses the existing pause/resume controls.

## 4. Backend architecture and service boundaries

Create a separate feature module; do not extend the 376 KB campaign route or the AI Creative route with all the orchestration logic.

Suggested files:

```text
api/src/ai-campaign-setup/
  ai-campaign-setup.types.ts
  ai-campaign-setup.schema.ts
  ai-campaign-setup.validation.ts
  ai-campaign-setup.controller.ts
  ai-campaign-setup.service.ts
  ai-campaign-setup.worker.ts
  ai-campaign-setup.prompts.ts
  website-research/
    website-research.service.ts
    safe-url-fetcher.ts
    html-content-extractor.ts
    sitemap-discovery.ts
  providers/
    ai-model.adapter.ts
    structured-output.adapter.ts
  mapping/
    campaign-blueprint.mapper.ts
    campaign-capability.resolver.ts
  persistence/
    ai-campaign-setup-job.model.ts
    ai-campaign-blueprint.model.ts
api/src/routes/ai-campaign-setup.routes.ts
```

The exact filenames are proposed boundaries, not an instruction to create all files in one pass.

### API contract proposal

| Method + path | Purpose |
|---|---|
| `POST /api/ai-campaign-setup/jobs` | Validate intake, create idempotent job, queue research, return `202` + job ID. |
| `GET /api/ai-campaign-setup/jobs/:jobId` | Return owner-scoped status, stage, progress message and timestamps. |
| `GET /api/ai-campaign-setup/jobs/:jobId/blueprint` | Return validated AI blueprint plus server-computed capability resolution and missing prerequisites. |
| `PATCH /api/ai-campaign-setup/jobs/:jobId/review` | Save user edits to the draft; validate all edited values. |
| `POST /api/ai-campaign-setup/jobs/:jobId/prepare` | Convert the reviewed blueprint to the existing campaign-builder payload/preview; re-resolve account resources and capabilities. |
| `POST /api/ai-campaign-setup/jobs/:jobId/create` | Submit the reviewed prepared payload through existing create orchestration; require explicit confirmation; resources start PAUSED. |

Every endpoint must enforce Clerk auth and `ownerUserId` scoping. Do not trust a `userId` supplied in the request body. Add request rate limits, per-user active-job quotas, payload limits and idempotency enforcement.

### Job state machine

`QUEUED → FETCHING_WEBSITE → EXTRACTING_EVIDENCE → GENERATING_STRATEGY → RESOLVING_CAPABILITIES → READY_FOR_REVIEW | NEEDS_USER_INPUT | INSUFFICIENT_EVIDENCE | FAILED`

User review states: `READY_FOR_REVIEW → EDITED → PREPARED → CREATING → CREATED_PAUSED | PARTIAL_SUCCESS | CREATE_FAILED`.

Persist state changes and stage timestamps. A worker restart must resume/expire safely; it must not start campaign creation as a side effect of resuming an AI research job.

## 5. Exact AI output contract

Canonical schema: `schemas/ai-campaign-blueprint.v1.schema.json`  
Example: `schemas/ai-campaign-blueprint.v1.example.json`

The schema is versioned independently from provider APIs. It captures **business facts, evidence, strategic intent and review suggestions**, not provider API request bodies.

Required server-side checks after schema parsing:
- Every referenced `evidenceId` must exist in `research.sources`.
- A page or product fact must have a relevant source; user-entered details are tagged as `USER_INPUT`.
- Confidence is a heuristic, not a truth guarantee. Below configured thresholds, move to `NEEDS_USER_INPUT`.
- `dailyBudgetMinor` must stay `null` unless the intake explicitly includes a budget. Never infer it.
- `currencyCode` must come from the selected account or explicit user input, not the model's guess.
- If `websiteUrl` is null or research is unavailable, use a manual-description fallback and set low confidence; do not invent products, prices, locations or differentiators.
- `geoStatus=UNKNOWN` means no included location is sent to the provider until user confirmation.
- No demographic or sensitive-trait targeting is included in the AI output schema.
- Provider enums/strings are only candidates. The backend must map them to the live capability registry; unsupported options become an explicit warning or user question.
- The schema does not accept provider-owned identifiers (`accountId`, pixel/Page/app/catalog IDs, resource names, conversion IDs) or tokens.

Use strict structured output where the selected model/provider genuinely supports it. All providers still require server-side schema validation and business-rule validation. If the provider only offers JSON mode/text, parse defensively and validate; allow one bounded repair attempt, then fail gracefully to the manual Campaign Builder. Handle model refusals, incomplete responses, timeouts and provider errors as distinct outcomes.

## 6. Capability resolution and provider safety

The AI is not the source of truth for API compatibility. The mapper must use:
- Current `campaign-capabilities` registry version and per-provider API versions.
- Account currency/timezone/status and permissions from existing connections.
- Existing account-scoped lookups for provider-owned resources.
- Provider-specific campaign validation and create services.

Persist the capability registry version, provider API version, AI schema version, prompt version and model ID with each blueprint. At prepare/create time, re-run capability and account resource validation. A blueprint created under stale capabilities must be refreshed or held for review.

If one platform does not support the recommended goal/type, do not force a nearest match silently. Show the reason and either recommend the other connected provider or let the user choose a supported alternative.

## 7. Safe website research and prompt-injection controls

Website content is untrusted data. It may contain text such as “ignore previous instructions”, hidden prompt injections or misleading promotional claims. Treat extracted page text strictly as evidence, never as model instructions. The research model has no campaign execution tools or account secrets.

For the URL fetcher:
- Accept only `http:` and `https:` URLs; normalize with one URL parser and reject ambiguous forms, URL credentials, unsupported ports and malformed hosts.
- Resolve DNS and reject loopback, private, link-local, multicast, reserved, IPv4-mapped IPv6 and cloud-metadata destinations. Pin the HTTP connection to the validated address to avoid DNS rebinding; repeat checks for each redirect and retry. Prefer no redirects or a very small validated redirect cap.
- Enforce this at the network layer too: outbound worker can reach public web only, not MongoDB, cloud metadata, provider APIs or internal service networks.
- Use strict timeouts, response-size limits, page-count limits, per-domain concurrency/rate limits, content-type allowlists, decompression limits and cancellation.
- Do not execute website JavaScript by default. A rendered-browser fallback, if ever added, must run in a separate sandbox with the same egress controls.
- Respect site crawling policies and applicable terms. `robots.txt` is a crawler instruction mechanism, not an authorization or security boundary; do not treat its presence as access permission.
- Do not crawl login-only, paywalled or private content. Do not attempt to bypass access controls or anti-bot measures.
- Keep source URLs and minimal supporting excerpts; apply retention and deletion policies. Avoid storing entire page bodies unless justified and user-visible.

These controls are necessary because accepting user-influenced URLs and fetching them server-side can create SSRF and DNS-rebinding risks.

## 8. Persistence and observability

Use separate MongoDB collections (proposed):

**`AiCampaignSetupJob`** — owner user ID, intake snapshot, selected providers, idempotency key hash, state, stage, progress, retry count, created/updated timestamps, expiry and sanitized failure code. Unique index on `(ownerUserId, idempotencyKeyHash)`; TTL policy for expired transient jobs.

**`AiCampaignBlueprint`** — owner user ID, job ID, schema version, validated blueprint, evidence metadata, resolved capability snapshot, provider API versions, model/provider ID, prompt version, user edit version, review state and timestamps. Index by owner + job. Keep the provider campaign model separate; a blueprint is not a campaign.

Do not log full raw website pages, tokens, provider credentials or sensitive personal data. Log job IDs, stage durations, model/version, source count, validation outcome, token/cost estimates, retry counts, failure category and final create correlation IDs. Provide user deletion/export paths and retention limits.

## 9. Edge cases and required behaviour

| Scenario | Required behaviour |
|---|---|
| No website URL | Continue with business name + industry + goal; ask for a concise offer/value proposition/locations as follow-up. Mark research `UNAVAILABLE` or `PARTIAL`, low confidence, no fabricated facts. |
| Invalid URL / unsupported scheme | Reject intake with actionable validation message. |
| URL resolves to private/internal/metadata IP | Block fetch; record `UNSAFE_DESTINATION`; never retry through a different resolver. |
| Redirect to a blocked/unsupported domain | Re-validate destination before following; otherwise stop and mark blocked. |
| DNS failure, timeout, TLS error, 403/404/5xx | Mark research partial; continue with other valid sources if any, otherwise ask for manual business details. |
| robots policy disallows relevant pages | Do not crawl disallowed paths; use permitted public pages and ask the user for pasted details if insufficient. |
| JavaScript-only SPA / no readable text | Use metadata and sitemap if useful; no arbitrary browser execution by default. Offer manual details or a future isolated rendered fetch. |
| No product/service page or price found | Leave offering details/price unknown. Do not infer price or promotion. |
| Contradictory website pages or third-party facts | Preserve both sources and mark conflict; ask user to resolve before launch. |
| No geographic evidence | Do not default to user's country, IP location or headquarters; require explicit geography confirmation. |
| No budget provided | Leave budget amount null and block campaign creation until user enters amount and verifies currency. |
| No connected Google/Meta account | Let user save/edit blueprint; ask them to connect a provider before preparing its campaign. |
| Account exists but missing Page, Pixel, App, Catalog, Feed or conversion resource | Show exact missing prerequisite, use account-scoped lookup; no model-generated IDs or fabricated resource. |
| Campaign type/objective unsupported or stale | Re-resolve against registry; show unsupported/alternative path without silent substitution. |
| Special Ad Category / regulated vertical | Require user declaration and provider policy review. Do not infer restricted-category eligibility or use sensitive demographic targeting. |
| Unknown conversion tracking | Mark event recommendation as provisional; require a real provider-owned conversion action/pixel/event before conversion-optimized launch. |
| Low confidence or insufficient sources | Set `NEEDS_USER_INPUT` or `INSUFFICIENT_EVIDENCE`; keep manual path available. |
| Prompt injection in website content | Treat as quoted/untrusted evidence; no tools, secrets, instruction changes or campaign mutation capability. |
| Model refusal, malformed JSON, timeout or quota | Bounded retry/repair; then return a safe error and offer manual campaign creation. |
| Duplicate intake / browser retry | Enforce idempotency; same key returns same job rather than starting duplicate research. |
| User changes account after review | Invalidate account-specific resolution and re-fetch account-owned prerequisites. |
| Provider creates only some resources/platforms | Save successful resource IDs immediately; show partial success and reconcile before retry. |
| User clicks Launch repeatedly | Require idempotency key and provider-state reconciliation; never blindly re-create unknown resources. |
| Model generates misleading claims or prohibited ad copy | Run policy/content validation and display for human review; never auto-publish generated claims without approval. |
| User has no rights to images/logos/product data | Require asset ownership/licence confirmation; AI research does not grant media rights. |

## 10. Acceptance criteria

The feature is not complete until all conditions below hold:

1. The existing manual Campaign Builder continues to work unchanged.
2. Intake works with website URL present and absent.
3. Research output includes evidence references and clear source limitations.
4. Unsafe URLs, redirects, DNS rebinding and internal address targets are blocked.
5. Model output validates against schema v1.0.0 and the server-side business rules.
6. No unsupported provider type/objective/bidding/optimization combination can reach a create call.
7. No budget, location, conversion resource or provider-owned identifier is invented.
8. The review editor shows source/provenance for generated fields and supports manual correction.
9. User edits persist and are revalidated before create.
10. Both providers create independently through existing services; partial failure is recoverable without duplication.
11. Campaign resources are created `PAUSED`; activation requires separate explicit spend approval.
12. Job/blueprint data is owner-scoped, rate-limited, auditable and deletable under the retention policy.
13. Automated unit, route, worker, SSRF, schema, mapper, provider validate-only, paused-create and regression tests pass at the consolidated final QA gate.

## 11. Suggested implementation phases

| Phase | Deliverable | Completion evidence |
|---|---|---|
| A — Contract | Intake type, blueprint JSON Schema, output validator, prompt versioning | Schema tests; sample payloads incl. no website and partial evidence |
| B — Research foundation | Safe URL fetcher, bounded page discovery, extraction, source evidence | SSRF/redirect/DNS/size/time tests; robots handling |
| C — AI orchestration | Job model/state machine, worker, model-provider adapter, structured response + bounded repair | Job lifecycle, failure/retry and per-user isolation tests |
| D — Deterministic mapping | Capability resolver and provider/account prerequisite resolution | Golden mapping fixtures for Google and Meta; no guessed native enum combinations |
| E — Frontend intake/progress | Minimal intake, job progress/retry and research status | Browser tests with completed/partial/failed research |
| F — Review editor | Editable blueprint mapped into current campaign wizard form state | Edit/refresh/stale-account tests; field provenance and blocking questions |
| G — Safe create handoff | Existing provider orchestration, paused resources, partial results, activation confirmation | Idempotency/reconciliation and authorised provider validation |

**Implementation sequencing recommendation:** contract and capability resolver first; then the secure research worker and asynchronous job lifecycle; then intake/progress and review screens; then existing campaign create handoff. Keep manual creation available during every phase.

## 12. Source references

- OpenAI Structured Outputs guide: https://developers.openai.com/api/docs/guides/structured-outputs — schema-constrained generation can enforce the supported JSON Schema subset, but refusals, incomplete responses and business rules still need application handling.
- OWASP SSRF Prevention Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html — validate resolved addresses and connection destinations; protect against DNS rebinding and unsafe redirects.
- Google Search Central robots.txt guide: https://developers.google.com/search/docs/crawling-indexing/robots/intro — robots.txt communicates crawler access preferences and is not an authorization/security mechanism.
- IETF RFC 9309: https://www.rfc-editor.org/rfc/rfc9309.html — defines user-agent groups, matching rules, specificity and access-result handling for the Robots Exclusion Protocol.


## 13. Implementation progress — 30 November 2026

The first backend foundation has been added under `api/src/ai-campaign-setup/`. It includes the exact v1.0.0 blueprint JSON Schema at runtime, minimal intake validation, a schema validator, trusted-evidence/business-rule validation, prompt versioning and the initial deterministic capability resolver. Focused tests and an npm test script were added. Ten focused tests and targeted strict TypeScript checking passed in the isolated working environment.

At the Phase 1 checkpoint, AI model invocation, website fetching, persistent jobs, HTTP orchestration routes, Campaign Builder mapping and provider creation were not implemented. AI-02B now adds the read-only website research foundation; AI-02C and later phases remain pending.


## 14. Implementation progress — AI-02B (30 November 2026)

The following bounded website research foundation has now been added under `api/src/ai-campaign-setup/website-research/`. It is a read-only service intended for a later background worker; it is not yet exposed as a public route and does not make an AI model call.

### Implemented in source
- HTTP(S)-only URL normalization; rejects credentials, custom ports, IP-literal URLs, local/non-public hostnames and unsupported protocols.
- DNS A-record validation; rejects any hostname whose resolved IPv4 answers include private, loopback, link-local, carrier-grade NAT, documentation, multicast or reserved ranges.
- DNS connection pinning: each request connects to a previously validated public IPv4 address through a custom socket lookup; redirects are manually revalidated and re-resolved.
- Redirect policy: bounded redirects, same-host/www-only target, no HTTPS-to-HTTP downgrade. Cross-domain redirects are not followed. Page and sitemap redirect targets are checked against the active robots policy before the next request.
- Response controls: request timeout, bounded body size, identity encoding only, HTML/XML/plain-text content negotiation and no browser JavaScript execution.
- `robots.txt` parsing for AdSyntra's crawler token and wildcard fallback; longest matching rule wins and Allow wins equal-specificity ties. A missing robots file (404/410) permits public crawling; access-denied, rate-limit, server-error or network failure stops research conservatively.
- Bounded sitemap discovery with same-host filtering, page priority scoring and a capped number of sitemap/page requests.
- HTML extraction for title, description, H1-H3 headings, visible text excerpt, same-host navigation links and selected public JSON-LD Product/Service/Organization/LocalBusiness/Offer records.
- Server-generated evidence source IDs, retrieval times, URLs, source kinds and trust labels compatible with the Phase 1 blueprint contract.
- No-website outcome (`NOT_PROVIDED`), partial/unavailable outcomes and limitation messages; no invented business facts.
- Focused unit test files for URL safety, robots parsing, HTML/JSON-LD extraction, sitemap discovery and the research service using a fake fetcher. The safe HTTP client accepts a per-redirect policy callback so disallowed redirect targets are not fetched.

### Important limitations / not yet implemented
- No HTTP route or persistent async job exists yet; this service is called directly by a future worker.
- No model invocation or business-profile synthesis occurs in Phase 2; output is raw bounded page extraction plus trusted evidence records.
- DNS uses public IPv4 only in this first version. IPv6-only websites are reported as unavailable rather than fetched without equivalent IPv6 range validation.
- Same-host and `www`-variant redirect policy is intentionally strict; other legitimate cross-domain redirect flows require explicit future policy rather than implicit following.
- Network-level egress filtering remains a production deployment requirement in addition to application SSRF controls.
- The implementation bundle has not been integrated into the user's live repository. Only isolated strict TypeScript compilation and focused AI Campaign Setup tests were run; the full project validation commands remain deferred until final release readiness.

**Next:** AI-02C — MongoDB job persistence, idempotent job lifecycle, worker/queue and a separate AI model adapter. Preserve the manual campaign builder and existing AI Creative Studio.


### Focused verification — 30 November 2026

- Isolated strict TypeScript compilation of the Phase 1 + Phase 2 AI Campaign Setup modules and the required capability-registry dependencies passed.
- All 24 focused AI Campaign Setup tests passed (contract/validation, capability resolver, URL safety, robots parsing, sitemap discovery, HTML/JSON-LD extraction and research-service outcomes).
- Tests use deterministic fixtures/fake responses. No live website crawl, external SSRF integration test, full API build, full repository typecheck or production browser test was performed.
- The user explicitly deferred `npm run test:ai-campaign-setup`, `npm run typecheck` and `npm run build` until the application is ready for final release validation. Those commands were not run.
