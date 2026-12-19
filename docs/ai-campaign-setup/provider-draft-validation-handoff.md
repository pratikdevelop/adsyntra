# AI Campaign Setup — provider draft validation handoff

## Purpose

The AI onboarding draft is persisted as a provider-neutral blueprint plus provider-specific draft envelopes. This endpoint prepares the existing campaign preflight request from that saved, account-bound draft without asking the browser to rebuild provider configuration.

## Endpoint

`POST /api/onboarding/runs/:runId/provider-draft/validation-request`

- Requires the authenticated owner of the onboarding run.
- Available only for beginner AI campaign onboarding.
- Accepts an empty request body; client-supplied provider IDs or configuration overrides are rejected.
- Uses the provider selection saved on the onboarding run and the saved provider draft.
- Requires a selected authenticated account and a provider draft whose readiness is `READY_FOR_PROVIDER_PREFLIGHT`.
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

## Existing selected-account lookup coverage

The selected-account enrichment reuses the existing authenticated provider services and binds account context from the user's active AdSyntra account record rather than supplied by the model.

- Google Ads: selected-customer User Lists are exposed for supported Display audience criteria; reusable Google Ads Audience resources are exposed for Performance Max audience signals; GeoTargetConstant, languageConstant, provider-owned image Asset resources and YouTube video Asset resources are resolved for applicable campaign types. Display landscape/square assets, Performance Max marketing images and logo candidates are filtered using returned image dimensions/aspect ratios. The draft handoff rechecks selected asset and audience values against the saved authenticated lookup options before constructing the create DTO. The handoff does not send a standalone conversion-action field because the current Search/Display/Performance Max create DTOs do not accept that field.
- Meta Ads: eligible Facebook Pages, Instagram identities, Pixel/Dataset resources, Custom Conversions, active Instant Forms, account-owned Custom Audiences and account-owned image hashes are loaded from the selected Ad Account/Page context. Billing-event options are recalculated from the server-side objective/optimization matrix when either changes.
- Meta targeting: included/excluded geographies and `adlocale` language IDs are converted to native targeting fields. Reviewed audience themes can be resolved to provider-returned interests and behaviors; demographic/protected-category suggestions are intentionally not surfaced. Selected IDs are never accepted as free-text resource paths.

The review screen can select images already present in the connected Google Ads or Meta Ad Account. It does not upload local AdSyntra Asset Library media during draft review or provider preflight; locally stored media must first be uploaded/synced to the selected provider account through the existing asset workflow. The onboarding selected-account enrichment calls the existing authenticated Google GeoTargetConstant and Meta location search services for proposed included/excluded places. It also loads targetable Google language constants for the applicable Google campaign types and Meta `adlocale` results. Options are deduplicated and are not auto-selected when ambiguous; a previous user selection is retained only while it remains in the refreshed provider options. The handoff adapter converts Google resources to `locations: [{ geoTargetConstantResourceName, negative }]` and `languages: [{ languageConstantResourceName }]`, and converts Meta location keys to native `targeting.geo_locations` / `targeting.excluded_geo_locations` plus numeric `targeting.locales`. Meta interest/behavior suggestions are searched from the reviewed audience themes, and selected results are grouped into native `targeting.flexible_spec` data. The main Campaign Builder's lookup flows remain separate.

## Known limitation

This is a validation-only handoff slice, not a declaration that every provider campaign type is production-ready. The adapter now normalizes Google Search keyword criteria, Display creative configuration, Performance Max asset groups/audience signals, Meta budget and placement settings, geographic/language targeting, conversion measurement and native Ad Creative fields into the existing campaign bundle contracts. The UI only allows provider-returned resource choices for account-owned values and lets advertisers edit/confirm the draft before preflight.

Remaining product gates include connecting private AdSyntra Asset Library uploads directly to provider-side upload/sync for assets that are not already present in the selected account, expanding detailed-targeting categories only where policy permits, confirming every supported campaign-type mapping against the full DTO/service contract, and performing provider validate-only checks with authorised test accounts. No test cases were added or run as part of this coding-first pass, and no live provider campaign creation, asset upload or resource mutation is enabled by the onboarding handoff.
