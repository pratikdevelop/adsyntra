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

## Known limitation

This is the first handoff slice, not a declaration that every provider campaign type is production-ready. Each supported Google and Meta campaign type still needs a DTO-level round-trip fixture proving that every mapped field matches the actual create-service contract. Account-owned resource options must continue to come from authenticated, selected-account lookups. Provider validate-only testing requires authorised test accounts and must not be simulated with fabricated responses.
