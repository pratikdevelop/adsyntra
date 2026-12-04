# Campaign persistence (`campaigns`)

`CampaignModel` (`api/src/models/campaign.model.ts`) stores unified cross-channel campaign records in MongoDB under the `campaigns` collection, served by `/api/campaigns` (`api/src/routes/campaign.routes.ts`).

## Collection: `campaigns`

**One document represents one logical, cross-channel campaign**; MongoDB `_id` is its application ID.

Top-level fields (`Campaign`):

- `ownerUserId` (immutable Clerk user ID; all queries must scope by this field)
- `contractVersion` (immutable payload/contract version)
- Shared campaign brief: `name`, `businessName`, `websiteUrl`, `description`, `objective`
- `platforms`: non-empty unique array of `"googleAds"` / `"metaAds"`
- `providers`: embedded object containing `providers.googleAds` and/or `providers.metaAds` (`ProviderCampaignData`)
- `createdAt`, `updatedAt` (Mongoose `timestamps: true`, `optimisticConcurrency: true`, `strict: "throw"`)

Each embedded `ProviderCampaignData` subdocument stores:

- `accountId`, `providerObjective`, `providerCampaignType`, `requestedProviderApiTarget`
- `configuration` (`Mixed`): full provider-specific configuration object (retained intact so edit/review flows never lose provider fields omitted by read APIs)
- Provider execution state: `providerCampaignId`, `providerCampaignResourceName`, `providerStatus`, `creationStatus` (default `"pending"`), `deliveryStatus` (default `"PAUSED"`), `resources` (`unknown[]`), `lastError`, `lastSyncedAt`

### Indexes

- `campaigns_owner_updated`: `{ ownerUserId: 1, updatedAt: -1 }`
- `campaigns_google_external_id_unique`: unique partial index on `{ ownerUserId: 1, "providers.googleAds.accountId": 1, "providers.googleAds.providerCampaignId": 1 }` (where `providerCampaignId` is a string)
- `campaigns_meta_external_id_unique`: unique partial index on `{ ownerUserId: 1, "providers.metaAds.accountId": 1, "providers.metaAds.providerCampaignId": 1 }` (where `providerCampaignId` is a string)
- Account-filtered list indexes: `{ ownerUserId: 1, "providers.googleAds.accountId": 1, updatedAt: -1 }` and `{ ownerUserId: 1, "providers.metaAds.accountId": 1, updatedAt: -1 }`

## Planned addition: `campaign_operations`

A separate `campaign_operations` idempotency/retry ledger (keyed by `(ownerUserId, idempotencyKey)` with request fingerprinting and per-provider attempt logs) is specified in [ads-platform-database-erd.md](./ads-platform-database-erd.md), and is **not yet implemented** as a Mongoose model in `api/src/models/`.

## Persistence and safety rules

- Never flatten Google Ads and Meta Ads configurations into a single shared provider object; keep provider settings isolated under `providers.googleAds` and `providers.metaAds`.
- Keep provider-native `deliveryStatus` as a string (defaulting to `"PAUSED"` for review); do not coerce Google and Meta statuses into one artificial enum.
- Never store OAuth access tokens or refresh tokens in campaign documents (provider tokens belong in `provider_connections` / `google_ads_platform_oauth_credentials`).
- External provider mutations cannot participate in a MongoDB transaction; persist sanitized errors and resource references per provider independently.

## MongoDB configuration

- Configure `MONGO_URI` in `api/.env` (`api/src/config/db.ts`).
- `MONGODB_DB_NAME` is optional and defaults to the URI database path or `ads_management`.
- MongoDB is connected during API startup; if `MONGO_URI` is missing or the connection fails, the server does not start.
