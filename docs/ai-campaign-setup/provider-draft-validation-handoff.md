# AI Campaign Setup — provider draft validation handoff

## Purpose

The AI onboarding draft is persisted as a provider-neutral blueprint plus provider-specific draft envelopes. This endpoint prepares the existing campaign preflight request from that saved, account-bound draft without asking the browser to rebuild provider configuration.

## Endpoint

`POST /api/onboarding/runs/:runId/provider-draft/validation-request`

- Requires the authenticated owner of the onboarding run.
- Available only for beginner AI campaign onboarding.
- Accepts an empty request body; client-supplied provider IDs or configuration overrides are rejected.
- Uses the provider selection saved on the onboarding run and the saved provider draft.
- Requires the currently selected active provider account to still match the account bound to each saved provider draft, and a provider draft whose readiness is `READY_FOR_PROVIDER_PREFLIGHT`. If the user switches accounts after draft generation, preflight is rejected until the draft is refreshed.
- Rejects blocking, invalid, unsupported, missing-required or unconfirmed fields.
- Returns a request compatible with the existing `POST /api/campaign-capabilities/preflight` endpoint.

## Safety properties

The generated request always contains:

```json
{
  "execution": {
    "validateOnly": true,
    "confirm": false
  }
}
```

The endpoint does not call a provider API, persist a Campaign, upload assets, or create provider resources. The browser should pass the returned `request` to the read-only campaign capability preflight endpoint. The existing provider create routes remain separate and require their own explicit confirmation gates.

## Mapping rules

- Provider account ID is taken from the account-bound `campaign.providerAccountId` field and copied to the shared provider envelope's `accountId`.
- Provider objective and campaign type are taken from the validated blueprint recommendation and resolved provider capability.
- Provider field paths are converted to nested provider configuration objects. Indexed paths such as `assetGroups[0].headlines` are preserved as arrays.
- Internal planning fields (such as `adSyntra.*` and `provider.*`) and account context are not sent as provider configuration.
- Null optional values are omitted.
- Prototype-polluting paths, duplicate leaves and conflicting parent/child paths are rejected.

## Targeted AI section refinement

The saved blueprint review supports targeted AI refinement for the **targeting** and **messaging** sections only.

- `POST /api/onboarding/runs/:runId/ai-campaign-draft/refine-section` accepts only a section name and an advertiser instruction (8–500 characters). Other body fields are rejected.
- Refinement reuses the blueprint's existing server-created evidence records and does not repeat website research. It rejects requests when the Business Profile evidence summary has changed since the full blueprint was generated.
- The model returns the full schema for compatibility, but the service takes only the requested section from that response and merges it into the current validated blueprint. Business identity, goal, research, strategy, provider recommendations, budget, currency, dates and the other blueprint section remain sourced from the saved version.
- The merged blueprint is run through the same strict schema and business-rule validation as initial generation. Evidence references must resolve to the original trusted source IDs; advertiser instructions do not become evidence.
- Provider draft suggestions are refreshed for the changed section. Existing user-entered field values and account lookup selections are preserved. When a currently selected account still matches the draft's account binding, its related resource options are refreshed; stale values are dropped if they are no longer present in the account's lookup response.
- The update uses a generation lease and an optimistic compare-and-swap save. A concurrent edit is not overwritten; the endpoint returns a conflict and releases its lease.

Strategy/provider recommendation, campaign objective/type, budget and schedule are deliberately not exposed as AI section-refinement targets in this slice.

## Existing selected-account lookup coverage

The selected-account enrichment reuses the existing authenticated provider services and binds account context from the user's active AdSyntra account record rather than supplied by the model.

- Google Ads: selected-customer User Lists are exposed for supported Display audience criteria; reusable Google Ads Audience resources are exposed for Performance Max audience signals; GeoTargetConstant, languageConstant, provider-owned image Asset resources and YouTube video Asset resources are resolved for applicable campaign types. Display landscape/square assets, Performance Max marketing images and logo candidates are filtered using returned image dimensions/aspect ratios. The draft handoff rechecks selected asset and audience values against the saved authenticated lookup options before constructing the create DTO. The handoff does not send a standalone conversion-action field because the current Search/Display/Performance Max create DTOs do not accept that field.
- Meta Ads: eligible Facebook Pages, Instagram identities, Pixel/Dataset resources, Custom Conversions, active Instant Forms, account-owned Custom Audiences and account-owned image hashes are loaded from the selected Ad Account/Page context. Billing-event options are recalculated from the server-side objective/optimization matrix when either changes.
- Meta targeting: included/excluded geographies and `adlocale` language IDs are converted to native targeting fields. Reviewed audience themes can be resolved to provider-returned interests and behaviors; demographic/protected-category suggestions are intentionally not surfaced. Selected IDs are never accepted as free-text resource paths.

The review screen can select images already present in the connected Google Ads or Meta Ad Account. It also exposes an explicit-confirmation **Upload to account** action for private AdSyntra Asset Library images in supported Google Display/PMax image and logo slots and the Meta Single Image creative slot. The upload endpoint reads only an Asset Library file owned by the authenticated caller, checks the selected active AdSyntra account still matches the provider draft, normalizes image formats/dimensions for the provider, and calls the existing Google image-asset or Meta AdImage upload service. The returned Google resource name or Meta image hash is appended to the authenticated lookup options and persisted as the selected draft value; provider asset synchronization is attempted so the image also appears in the Asset Library's provider records. Upload failure or a post-upload draft compare-and-swap conflict is reported separately; the user may need to refresh the account assets if the provider accepted an upload but the draft could not be saved. Unapproved AI-generated logos are blocked until approved in the Asset Library. The upload action creates provider media only; it does not create a Campaign, Ad Group, Ad Set, Ad Creative or Ad. The validation-request and preflight endpoints remain read-only and never upload. The onboarding selected-account enrichment calls the existing authenticated Google GeoTargetConstant and Meta location search services for proposed included/excluded places. It also loads targetable Google language constants for the applicable Google campaign types and Meta `adlocale` results. Options are deduplicated and are not auto-selected when ambiguous; a previous user selection is retained only while it remains in the refreshed provider options. The handoff adapter converts Google resources to `locations: [{ geoTargetConstantResourceName, negative }]` and `languages: [{ languageConstantResourceName }]`, and converts Meta location keys to native `targeting.geo_locations` / `targeting.excluded_geo_locations` plus numeric `targeting.locales`. Meta interest/behavior suggestions are searched from the reviewed audience themes, and selected results are grouped into native `targeting.flexible_spec` data. The main Campaign Builder's lookup flows remain separate.

## Known limitation

This is a validation-only handoff slice, not a declaration that every provider campaign type is production-ready. The adapter now normalizes Google Search keyword criteria, Display creative configuration, Performance Max asset groups/audience signals, Meta budget and placement settings, geographic/language targeting, conversion measurement and native Ad Creative fields into the existing campaign bundle contracts. The UI only allows provider-returned resource choices for account-owned values and lets advertisers edit/confirm the draft before preflight.

Remaining product gates include expanding private media upload support beyond Google Display/PMax image/logo slots and Meta Single Image creative images (for example, video and carousel workflows), expanding detailed-targeting categories only where policy permits, confirming every supported campaign-type mapping against the full DTO/service contract, and performing provider validate-only checks with authorised test accounts. No test cases were added or run as part of this coding-first pass. The explicit media-upload endpoint can create provider image assets after user confirmation; campaign, ad group, Ad Set, Ad Creative and Ad creation remain outside that endpoint and outside the read-only preflight handoff.
