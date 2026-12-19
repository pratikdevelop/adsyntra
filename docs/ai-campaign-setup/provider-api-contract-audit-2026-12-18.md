# AI Campaign Setup — provider API contract audit

**Audit date:** 2026-12-18  
**Repository branch:** `feature/ai-campaign-setup`  
**Scope:** Google Ads API and Meta Marketing API rules relevant to AI-assisted campaign planning, provider-specific draft configuration, validation and create handoff.

This document separates official provider behavior from AdSyntra's current source-code implementation. A capability marked implemented in source is not evidence of live provider verification or approval for every account.

## Google Ads API

**AdSyntra baseline:** Google Ads API `v26` (configured by `GOOGLE_ADS_API_VERSION`; fallback `v26`).

Official references:

- [Campaign creation](https://developers.google.com/google-ads/api/docs/campaigns/create-campaigns)
- [Search campaign getting started](https://developers.google.com/google-ads/api/docs/campaigns/search-campaigns/getting-started)
- [Google Ads API structure and mutate operations](https://developers.google.com/google-ads/api/docs/concepts/api-structure)
- [Bulk mutate operations](https://developers.google.com/google-ads/api/docs/mutating/bulk-mutate)
- [Performance Max asset groups](https://developers.google.com/google-ads/api/performance-max/asset-groups)
- [Performance Max asset requirements](https://developers.google.com/google-ads/api/performance-max/asset-requirements)
- [Demand Gen campaigns](https://developers.google.com/google-ads/api/docs/demand-gen/overview)

### Resource and validation rules

- Search uses a Campaign Budget, Campaign, Ad Group, Ad Group Ad and keyword/ad-group criteria. The builder must preserve the Google resource hierarchy and validate the complete resource graph.
- Search manual language targeting must not be offered as a normal campaign criterion in the current v26 implementation.
- Performance Max is not an Ad Group campaign. It uses Campaign → Asset Group → Asset Group Assets / Signals, with campaign criteria where applicable.
- A non-retail Performance Max asset group requires at least one final URL, 3–15 headlines (max 30 characters), 1–5 long headlines (max 90), 2–5 descriptions (max 90), at least one landscape marketing image (1.91:1) and one square marketing image (1:1). When brand guidelines are disabled, business name and square logo assets are also required at Asset Group level. When enabled, business name, landscape logo and square logo must be linked at Campaign level. Do not copy a short headline into a long-headline field or duplicate an image into a different asset role to satisfy minimums.
- Demand Gen has its own Ad Group and asset/creative requirements and controls. It is not a renamed Search, standard Display or Performance Max campaign.
- Google Ads mutate requests support `validate_only`. Use it as a no-write validation stage before the actual create request. Bulk mutate is atomic by default; do not introduce partial failure unless the workflow deliberately reconciles partial provider resource creation.
- Account currency, customer resource names, conversion goals/actions, geo target constants and other account-owned resources must be resolved through authenticated lookups. The LLM must never author these IDs.
- For non-retail Performance Max, create the AssetGroup and link all minimum required AssetGroupAsset records in the same atomic bulk mutate request. AssetGroupAsset linking does not support partial failure; the application must not spread the minimum asset set over separate requests.

### Current AdSyntra scope

| Campaign type | Current draft coverage | Create status in registry |
|---|---|---|
| Search | Provider-specific draft layer; budget/bidding/targeting/keyword/RSA and conversion lookup requirements are described | Implemented in source; live verification still required |
| Display | Provider-specific draft layer; responsive display text and media/audience inputs are described | Implemented in source; feature-level limitations remain |
| Performance Max | Asset Group hierarchy, text/media assets, search themes and audience signals are represented | Implemented in source; full asset/account validation still required |
| Demand Gen | Planning/preview only until the complete Ad Group + creative path is wired and verified | Partial |
| Shopping | Planning/preview only; Merchant Center and product feed prerequisites remain | Partial |
| Hotel | Blocked by Hotel Center and resource requirements | Blocked external |
| App | Planning only; app subtype and asset create path not connected | Not implemented |
| Classic Video | Read/report only | Read only |

## Meta Marketing API

**AdSyntra baseline:** Graph / Marketing API `v26.0` (configured by `META_GRAPH_API_VERSION`; backwards-compatible fallback `META_ADS_API_VERSION`).

**Version note:** The official Meta reference and changelog now document `v27.0`. The current application default remains `v26.0`. Do not silently change the production default: first inspect v27 breaking changes, update request/response contracts, run contract tests and perform an authorised test-account validation. Keep API version explicit in draft metadata and provider requests.

Official references:

- [Marketing API reference](https://developers.facebook.com/docs/marketing-api/)
- [Graph API changelog v27.0](https://developers.facebook.com/docs/graph-api/changelog/v27.0)
- [Ad Campaign object](https://developers.facebook.com/docs/marketing-api/reference/adcampaigngroup/)
- [Ad Set object](https://developers.facebook.com/docs/graph-api/reference/ad-campaign/)
- [Ad object](https://developers.facebook.com/docs/marketing-api/reference/ad-group/)
- [Ad Creative object](https://developers.facebook.com/docs/marketing-api/reference/adcreative/)

### Resource and validation rules

- Preserve Meta's Campaign → Ad Set → Ad hierarchy. AdCreative and uploaded media are separate resources referenced by an Ad.
- Campaign objective constrains compatible Ad Set optimization, destination and Ad creative configurations. Validate the full combination, not each field in isolation.
- Explicitly collect Special Ad Category declarations. The current Campaign contract uses `special_ad_categories`; a genuine “no special category” declaration must be deliberate and not inferred by AI. When a category applies, enforce the associated targeting restrictions and country information.
- Ad Set fields such as budget ownership/amount, schedule, optimization goal, billing event, bid strategy, geo/audience targeting and placements have cross-field compatibility rules.
- Account currency, Page identity, Instagram identity, Pixel/Dataset, conversion events, Instant Forms, Ad Account audiences, Catalogs and Product Sets are account-owned provider resources. Fetch and validate them through authenticated lookups.
- Create Campaign, Ad Set, Ad and supported creative resources as `PAUSED`. Provider validation is not proof that delivery policy review or event measurement is healthy.
- Meta's current live-create gate in AdSyntra is intentionally narrow: Auction + Single Image and the allowlisted objective/optimization/destination combinations. Video, Carousel, Catalog/DPA and unlisted combinations must remain preview-only or blocked.

### Current guarded live-create combinations in AdSyntra

- `OUTCOME_SALES | OFFSITE_CONVERSIONS | WEBSITE`
- `OUTCOME_TRAFFIC | LANDING_PAGE_VIEWS | WEBSITE`
- `OUTCOME_TRAFFIC | LINK_CLICKS | WEBSITE`
- `OUTCOME_LEADS | LEAD_GENERATION | INSTANT_FORM`
- `OUTCOME_LEADS | OFFSITE_CONVERSIONS | WEBSITE`

This allowlist is a source-code guard, not a claim that every connected Meta account satisfies the permission, billing, Page, Pixel/Form, policy and targeting prerequisites. Reuse the server-side `evaluateMetaLiveCreationSupport` gate and the existing provider preflight; do not maintain a second, broader client-side allowlist.

## AdSyntra architecture decision

1. The LLM generates the evidence-backed business strategy and copy blueprint only.
2. The backend deterministically builds a versioned provider draft envelope from that validated blueprint and the current Capability Registry.
3. Each provider field carries its path, resource, requirement classification, state, source, evidence references, validation constraints, confirmation requirement and blocking state.
4. No provider identifiers, account currency, budget, schedule, Page/Pixel/Form identifiers or resource names are invented by the model.
5. The provider draft is planning/review data. It does not authorise provider mutations. Account connection and lookup, advertiser input, field-level validation, provider preflight and explicit confirmation are separate stages.
6. Existing onboarding runs with a saved pre-provider-draft blueprint are backfilled deterministically from their stored blueprint/capability snapshot on the next canonical draft request; this does not consume another LLM generation.
6. The existing global create routes and provider-specific creation services remain the only path to provider resource creation. New campaigns stay paused and require the existing confirmation gates.

## Implementation audit update — 2026-12-19

This addendum records the current PR #26 provider-draft implementation review. It does not mark a provider path production-verified.

### Official documentation updates checked on 2026-12-19

- Google Ads v26 Search campaign guide: https://developers.google.com/google-ads/api/docs/campaigns/search-campaigns/getting-started
- Google Ads Demand Gen creation and channel controls:
  - https://developers.google.com/google-ads/api/docs/demand-gen/create-campaign
  - https://developers.google.com/google-ads/api/docs/demand-gen/channel-controls
- Google Ads Demand Gen overview: https://developers.google.com/google-ads/api/docs/demand-gen/overview
- Meta Marketing API v27 Campaign reference: https://developers.facebook.com/docs/marketing-api/reference/adcampaigngroup/
- Meta Marketing API v27 Ad Set reference: https://developers.facebook.com/docs/graph-api/reference/ad-campaign/
- Meta Marketing API v27 Ad Creative reference: https://developers.facebook.com/docs/marketing-api/reference/adcreative/
- Meta Graph API changelog / version lifecycle: https://developers.facebook.com/docs/graph-api/changelog/v27.0

Meta's live public reference currently includes `ONLINE_GAMBLING_AND_GAMING` and `FINANCIAL_PRODUCTS_SERVICES` in the campaign `special_ad_categories` enum as well as the commonly listed housing/employment/credit/issues-election-politics values. The onboarding draft now exposes the full category set already accepted by AdSyntra's Meta prerequisite policy. Country/category eligibility still must be checked against the configured API version and the selected country.

### PR #26 changes in this review slice

- Provider-draft and provider-gateway Meta objective/optimization/destination/format/buying-type checks now share the same fail-closed candidate function. The supported live candidate set remains Auction + Single Image + the five exact allowlisted combinations listed above.
- Duplicate provider field paths now fail closed as `BLOCKED`; a duplicate Performance Max EU political declaration field was removed.
- Meta draft now separates included and excluded locations and their separate account-resolved geo resources. It also exposes optional `location_types` rather than treating all presence behaviours as interchangeable.
- Meta manual publisher/position choices were aligned to the server prerequisite allowlist for the pinned v26.0 application baseline. Threads and WhatsApp placement controls were removed from the onboarding draft because the current prerequisite service rejects those platforms.
- Meta draft coverage includes Ad Set/Ad/Creative names, account-owned audience/locale/detailed-targeting lookup requirements, policy-conditional demographic inputs, Advantage+ controls, and date/lifetime-budget cross-field checks.
- Special Ad Category choices now include `FINANCIAL_PRODUCTS_SERVICES` and `ONLINE_GAMBLING_AND_GAMING`, consistent with the existing server prerequisite categories and the current official Meta Campaign reference.
- Regression test cases were added for unique field paths across Google Search/Display/Performance Max and Meta; Meta name fields; Special Ad Category/demographic behavior; account-owned lookup fields; included/excluded geography; v26 placement options; date ordering; lifetime budget end time; Advantage+ age ranges; and the shared Meta live-create allowlist.

### Production boundary that remains

The current onboarding provider draft is still **planning/review data**: `providerMutationAllowed=false` and `canCreateCampaign=false`. The existing authenticated Campaign Capability Preflight route accepts a validated provider configuration and performs account/permission/prerequisite checks, but the onboarding field envelope does not yet have a complete, tested round-trip mapper into `CreateCampaignRequest.providers.*.configuration`. The onboarding UI also does not yet resolve all required account-owned options into those fields after account selection.

Before enabling provider operations from AI drafts, implement and verify:

1. A typed, provider-specific draft-to-create-configuration mapper for every live-enabled campaign type. It must round-trip every field without loss and convert display values to provider formats (e.g. Meta numeric gender IDs, location-resource objects and minor currency units).
2. Authenticated account/resource resolution for selected Google customer / Meta Ad Account, Page, Instagram identity, Pixel/Dataset, event/Custom Conversion, Instant Form, geo resources, eligible audiences, locale IDs, account currency/timezone and other required resources. IDs must be verified as accessible to the authenticated user and selected account.
3. A post-connection onboarding continuation that fills lookup-only fields, preserves the user-edited draft and shows unresolved inputs without allowing free-text resource IDs.
4. A read-only local/registry preflight followed by actual Google `validate_only` for Google-supported campaign create operations. Keep the Meta validation/prerequisite gate read-only and fail closed when the API does not provide a non-mutating validation path for a particular resource operation.
5. A separate, explicit approval flow for live creation. Campaign and every child resource must be PAUSED; creation retries must be idempotent and provider resource IDs must come only from provider responses.
6. Authorised provider test-account verification for each live-enabled campaign type, plus tests for failure/partial failure, duplicate retry, missing resources, permissions, policy restrictions and no accidental live mutation.

### Meta API version decision

The public Meta documentation is now at v27.0, while AdSyntra's configured integration and objective/optimization/billing compatibility matrix are pinned to v26.0. Keep v26.0 for this PR until the v27 change log is mapped into the request types, billing matrix, placement prerequisites, provider error handling and contract tests. Do not advertise the v27 docs as evidence that the v26 implementation supports every v27 field.

## Verification still required before production

- Run API typecheck and the targeted AI Campaign Setup / Capability Registry / Meta creation tests in CI or a local checkout.
- Validate serialization and restoration of the new provider draft on an existing and new onboarding run.
- Test Google Search, Display and Performance Max against authorised test customers using Google `validate_only` before any controlled create.
- Test each allowlisted Meta combination against an authorised test Ad Account; inspect each partial-failure/checkpoint path and verify created resources remain paused.
- Validate v27 Meta compatibility separately before changing the application default from v26.0.
- Verify account-level permissions, currency, conversion measurement, Page ownership, Pixel/Event health, Instant Form ownership, Special Ad Category handling and placement/creative compatibility.
- Record the exact provider test-account setup, API versions, response/error IDs and test date. Do not claim live verification based only on source inspection.

