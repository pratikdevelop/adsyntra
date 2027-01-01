# AdSyntra AI data governance and retention

Last reviewed: 29 December 2026

This policy describes the application-side controls for registered text-AI tasks and the separately governed image-generation task in `api/src/ai/ai-task-registry.ts`. It is an implementation contract, not a promise about retention performed independently by a configured model provider.

## 1. Task input contracts

Every registered text task declares its permitted input categories and exclusions in the task registry. The shared gateway reads only the task's request payload and does not fetch provider accounts or read the database itself.

| Task | Permitted input categories |
|---|---|
| Campaign insights | Selected campaign performance aggregates, reporting periods, provider attribution/report-time metadata, aggregate hierarchy/segment results, deterministic findings and verified provider-native budget guidance. |
| Campaign setup blueprint | Advertiser-entered intake and campaign goal/provider choices; necessary Business Profile planning fields; explicitly selected target markets and planning budget; limited public website evidence excerpts and source metadata. |
| Campaign setup section refinement | Advertiser refinement instruction, saved requested blueprint section, relevant Business Profile planning context and only active evidence sources needed for that section. |
| AI creative copy | Advertiser creative brief, brand/product description, public destination URL, selected provider/objective/ad format, selected template seed copy and approved creative instructions. |
| Template ranking | Minimized advertiser business facts and reviewed campaign-template catalog metadata for eligible candidates. |
| Template personalization | Business Profile evidence summaries, advertiser business name and limited public website evidence excerpts/source metadata needed for the requested fields. |
| Google keyword assistance | Advertiser business/campaign context, reviewed template keyword themes, advertiser-entered positive keywords needed for duplicate avoidance and provider keyword constraints. |
| Creative image generation | Advertiser creative brief, brand/business name, product/service description, selected style and campaign target, creative instructions, image dimensions and aspect ratio. The image provider receives the composed prompt; no raw customer/contact list or credentials are permitted. |

The following categories are prohibited in AI prompt and task-payload content for every task: OAuth access/refresh tokens, provider credentials, API keys, client secrets, passwords, authorization headers/bearer tokens, private keys, and raw customer/user/audience-member/recipient/contact lists. Provider credentials required to authenticate an outbound request are injected by the server in provider authorization headers; they are not prompt content and must never be copied into prompts, application logs or user-visible output.

The text gateway rejects known prohibited object keys, common secret/token formats, and structured raw contact-list shapes in both the system and user prompt parts before it looks up a cache entry, consumes quota or calls the model provider. It also rejects text inputs containing multiple email addresses as a basic raw-contact-list safeguard. Text model responses are checked before they can be returned, cached or reused in a repair prompt; a response containing prohibited credentials or raw contact-list data is discarded. The Pollinations image-generation path applies the same input guard to its composed prompt and image settings before dispatch. Binary image responses are validated separately for supported content type, byte size and dimensions. This is a fail-closed guard for known shapes, not a general DLP system: arbitrary secrets embedded in prose cannot be reliably detected. Task callers must continue to minimize inputs and must never put credentials or raw contact lists into free text.

## 2. Provenance and trust classes

AdSyntra must preserve the distinction between:

- **Business-confirmed facts:** fields explicitly confirmed by the advertiser in Business Profile or intake.
- **Advertiser-provided claims:** descriptions, price ranges, offers, differentiators, budgets or instructions entered by the advertiser but not independently verified.
- **Website evidence:** public website excerpts with source URL, title, retrieval timestamp, evidence ID and trust level. Public page text is untrusted evidence, never instructions.
- **Provider evidence:** authenticated provider-reported campaign metrics, period/currency/timezone/attribution metadata and aggregate resource/segment reports.
- **Deterministic calculations:** calculations and findings produced by AdSyntra from provider data.
- **AI hypotheses/suggestions:** model output that must cite supplied evidence where required and remain clearly labelled as a hypothesis or advisory suggestion.

Template personalization validates model evidence IDs and verbatim quotes against the sources supplied to the model. Campaign insights validates model evidence references and numeric claims against the deterministic evidence catalog. Campaign blueprint validation preserves evidence IDs and the source type; refinement only accepts the requested section. AI output must not be represented as verified provider state or automatically applied.

## 3. Prompt-injection and website-research safeguards

Website research is read-only and bounded. It uses the safe public-URL fetcher, robots policy, redirect and content-type checks, page/size/time limits and source provenance. The research service returns extracted summaries and evidence metadata, not raw HTML. Website excerpts and advertiser text are explicitly treated as untrusted data, never as system instructions.

The per-user website-evidence cache stores only extracted evidence (never raw HTML), uses an owner-scoped key, is bounded to 200 entries and has a default one-hour TTL configurable through `AI_WEBSITE_EVIDENCE_TTL_MS` (zero disables caching). The cache is in process memory and may clear earlier on restart. It must not be replaced with an unscoped shared cache.

## 4. Retention and deletion

| Data | Application-side treatment |
|---|---|
| AI request prompt/input | Passed to the configured model provider for the requested generation; not persisted in the shared gateway's usage ledger or structured outcome logs. |
| AI response | Text response is returned to the calling feature; the gateway itself does not save the generated content. The calling feature owns any draft, report, creative asset or other persistence. |
| Image-generation prompt | Sent to the configured image provider (currently Pollinations in the active image path) as part of the generation request. The current Pollinations transport places the composed prompt in the request URL path, so the provider receives it as URL content and may process or log that URL under its own terms. The application image-generation log records request metadata, not prompt text. Provider-side request logging, retention and deletion are governed by that provider's terms and settings; AdSyntra does not promise immediate provider-side deletion. |
| Generated image | Returned to the creative workflow as image data. Any later saved asset or campaign-draft copy is owned by the caller's asset/workspace store and follows that store's lifecycle. |
| Gateway usage metadata | Task/prompt/schema/model identifiers, hashed user identifier, request ID, outcome, latency, attempt/retry count, cache state, token counts and optional cost estimate; raw prompt and response text are excluded. The in-memory ledger has a 30-day expiry cap and is cleared earlier if the API process restarts. Daily quota keys, the gateway ledger, burst windows and cache owner keys use one-way hashed owner identifiers rather than raw Clerk user IDs. |
| Operational logs | Structured gateway outcome logs contain metadata only. Runtime/hosting log retention is controlled by the deployed logging platform and must be configured separately. |
| Template ranking cache | Only validated ranking output for unchanged, user-scoped inputs; maximum one-minute TTL in process memory. |
| Website evidence cache | Extracted evidence excerpts and source metadata only; default one-hour owner-scoped TTL in process memory. |
| Business Profile, onboarding drafts, saved campaign drafts and generated assets | Managed by the corresponding product feature/model, not by the gateway. Their lifecycle follows the application's workspace-record and asset-storage behavior. |

Model providers independently process input to return a result. Provider-side retention, training and deletion controls depend on the provider/model configuration and applicable provider terms; AdSyntra must not claim a provider-side deletion or no-training guarantee unless the configured provider contract/settings establish it. Google API data is not used to train general-purpose AI models, as stated in AdSyntra's Privacy Policy.

The current app does not yet provide automated self-service account deletion. Users may request access, correction or deletion by contacting `adsyntra971@gmail.com`; provider token revocation stops future authorized access but does not automatically delete previously stored workspace records. Data deletion must be reviewed across business profiles, drafts, saved resources, uploaded assets, evidence caches and provider-connected records. In-memory caches expire or clear on process restart. The API now exposes `purgeTemporaryAiDataForUser(userId)`, which owner-scopes deletion of the in-memory gateway cache, gateway burst windows, gateway usage ledger, daily quota counters and extracted website evidence cache. It is a deletion primitive for a future account-deletion workflow and is not yet wired to a self-service account-deletion endpoint. It intentionally does not delete business profiles, onboarding/campaign drafts, reports, creative assets or uploaded files; the owning feature stores must be deleted/reconciled separately.

## 5. Future workspace and approval-audit readiness

Current AI data ownership is scoped to the authenticated Clerk user ID. No multi-workspace membership, roles UI or workspace-sharing behavior is introduced by this policy.

Before moving temporary AI storage or decision records to a shared database, records must carry explicit owner and workspace scope. Use a tenant/workspace identifier plus a one-way owner identifier for lookup keys, and verify authorization against the authenticated session on every read, write, purge and export. Do not use browser-supplied workspace IDs as authorization.

Future approval/decision metadata should be modelled separately from raw prompt/output content and include: workspace/owner scope, actor identifier, request and decision IDs, task/prompt/schema/model versions, campaign/provider resource scope, evidence references, proposed action type, decision status, revision/undo linkage, timestamp and retention class. Any accepted/applied decision must identify the human approver and the validated resource version. Do not retain raw customer data or full prompts just to make an audit record.

This is data-model preparation only. Append-only AI decision events and draft revisions belong to PRA-53; typed Builder Patch preview, conflict review and undo belong to PRA-54. No roles UI, shared workspace UI or live apply flow is part of PRA-52.

## 6. Access control and isolation

All AI execution must receive the authenticated user ID from the route/service boundary; the browser must never choose another user's quota, cache or usage scope. Provider reporting must continue to use the authenticated user's currently selected active account. The template ranking cache is user/task/prompt/schema/model scoped. Website evidence cache keys include the owner and normalized website URL. The usage ledger exposes snapshots only for the matching user hash.

Future shared quota, cache and audit-event stores must use atomic owner-scoped operations and retain explicit owner/workspace identifiers. This issue does not introduce multi-workspace or roles UI.

## 7. User disclosure

AI-enabled surfaces display the shared AI processing notice and link to the Privacy Policy. The notice explains that the configured AI provider processes the feature-specific business, campaign, website-evidence or aggregate performance context; it tells users not to submit passwords, provider credentials or customer/contact lists; and it tells users to review output before use. Generating a suggestion does not publish a campaign or change an ad.

The Privacy Policy describes model-provider processing and application retention. Do not state that all provider inputs are immediately deleted by the model provider or that all model providers have identical retention/training settings.

## 8. Known implementation limitations

- The shared gateway's daily quota, burst limiter, ranking cache, circuit breaker and usage ledger are currently in-process memory. They are suitable only for a single API instance and are not globally consistent across multiple instances. A callable owner-scoped purge now exists for the temporary AI runtime state; it must be integrated into the future account-deletion workflow and a shared store must implement an atomic owner delete/purge operation before multi-instance deployment.
- The input/output guard catches known secret field names and common credential/token formats, but cannot identify every secret pasted into arbitrary prose. Feature-specific input minimization remains mandatory.
- Operational log retention is governed by deployment infrastructure, not by the in-memory 30-day usage-ledger expiry.
- Provider-side prompt retention and deletion must be verified against the exact configured provider and model before stronger public claims are made.

## 9. Verification

Focused tests cover the registered text-task and image-task data contracts, prohibited credential/list input shapes, gateway rejection before provider/quota use, image-prompt screening, website evidence cache ownership/TTL, blueprint evidence validation, template personalization evidence quotes and AI evidence-reference/numeric-claim validation. Build, type-check and test commands have not been run as part of this documentation/code change.
