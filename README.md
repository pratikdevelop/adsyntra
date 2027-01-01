# AdSyntra

**A unified advertising management platform for Google Ads and Meta Ads, with AI-assisted campaign creation.**

AdSyntra lets a business connect its advertising accounts, create and manage campaigns across Google Ads and Meta Ads from one workspace, generate ad creatives with AI, and keep control over every consequential action. AI suggests; the user confirms.

> **Project status: pre-release.**
> Much of the provider integration is implemented in source but has **not** been verified end-to-end against live Google Ads / Meta accounts, and the consolidated release-validation phase is still pending. Do not treat this repository as production-verified until that phase is complete. See [Project status](#project-status) for a per-area breakdown and [Production checklist](#production-checklist) before deploying.

---

## Table of contents

- [Overview](#overview)
- [Project status](#project-status)
- [Key features](#key-features)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Repository layout](#repository-layout)
- [Getting started](#getting-started)
- [Configuration reference](#configuration-reference)
- [API overview](#api-overview)
- [Security model](#security-model)
- [Production checklist](#production-checklist)
- [Development](#development)
- [Troubleshooting](#troubleshooting)
- [Documentation](#documentation)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)

---

## Overview

AdSyntra is a monorepo with two applications:

| Application | Directory | Description |
|---|---|---|
| **API** | [`api/`](./api) | Node.js / Express / TypeScript REST API. Owns authentication checks, provider OAuth, Google Ads and Meta Marketing API integration, campaign creation, AI services, asset storage and MongoDB persistence. |
| **Frontend** | [`frontend/`](./frontend) | Next.js (App Router) web app. Clerk-authenticated dashboard for onboarding, campaigns, ads, assets, audiences, conversions, billing and AI creative tools. |

Product principles that shape the codebase:

- **Provider-aware, not lowest-common-denominator.** A shared campaign intent, with Google Ads and Meta Ads structures built separately to match each provider's capabilities.
- **Capability-gated.** A server-side Campaign Capability Registry decides what each provider workflow can do, and the UI and API both enforce it.
- **Safe by default.** New provider resources are created `PAUSED`. Live execution requires explicit user confirmation. Risky provider operations are behind fail-closed feature flags.
- **Evidence before assumption.** Website content and provider account facts are treated as untrusted evidence, never as instructions.

---

## Project status

Status labels describe **source implementation**, not live provider verification. They mirror the Campaign Capability Registry (`api/src/campaign-capabilities/`), which is the source of truth for what the application will allow.

| Area | Status | Notes |
|---|---|---|
| Google Ads — Search | Implemented in source | Complete creation workflow. |
| Google Ads — Display | Implemented in source | Existing campaigns remain manageable; Google is moving new Display creation toward Demand Gen. |
| Google Ads — Performance Max | Implemented in source | Standard PMax with asset groups. |
| Google Ads — Demand Gen | Not implemented | Helper functions exist; no complete creation workflow yet. |
| Google Ads — Shopping | Not implemented | Merchant Center lookups exist. |
| Google Ads — App | Not implemented | Package / App Store ID validation exists. |
| Google Ads — Hotel | Blocked (external) | Requires a Hotel Center link. Legacy management only. |
| Google Ads — Classic Video | Read-only | No creation. |
| Meta Ads | Partial, guarded | Single Image creatives for Website Sales / Traffic and Page-owned Instant Form Leads pass a configuration-aware live gate. Other formats and destinations (video, carousel, messaging, app promotion, catalog) are preview-only or separately gated. All new resources are created `PAUSED`. |
| Onboarding and provider-account provisioning | Implemented, flag-gated | Business profile, onboarding runs, account discovery and provisioning operations. Business-portfolio and ad-account creation are **off by default**. |
| AI Template Finder | Implemented | Business-context-aware campaign template recommendation and keyword assistance. |
| AI Creative Studio | Implemented | AI text, image and video creative generation feeding the Asset Library. |
| AI Campaign Setup (blueprint pipeline) | Foundation only | Typed contracts, schema validation, capability resolver and a hardened website-research service exist under `api/src/ai-campaign-setup/`. **Not yet exposed over HTTP**, no job orchestration, no model call, no UI. |
| Automated tests and live provider checks | Final validation pending | Test scripts exist (see [Development](#development)); the consolidated release gate has not been completed. |

The live roadmap is [`docs/unified-ads-platform/plan.md`](./docs/unified-ads-platform/plan.md).

---

## Key features

- **Unified campaign workspace.** One list and one builder for Google Ads and Meta Ads campaigns, with provider-specific configuration.
- **Capability registry and preflight.** `/api/campaign-capabilities` exposes what each campaign type supports, and `POST /api/campaign-capabilities/preflight` checks a request before execution.
- **Validate-only vs. live execution.** Requests can be validated without creating provider resources. A successful validate-only response does not mean a provider resource exists.
- **Account connection and onboarding.** Google and Meta OAuth, account discovery, readiness checks (including Google Ads API access level), and guided provisioning.
- **Asset Library.** Private image and video uploads, review workflow and per-user storage, reused by Google and Meta creative flows.
- **AI creative tools.** Ad copy, image and video generation using configurable LLM and image providers.
- **Campaign templates.** A curated catalog with deterministic and AI-assisted recommendations based on the saved business profile.
- **Audiences and conversions.** Google user lists and Meta website custom audiences; Google conversion actions, Meta pixel website verification and custom conversions.
- **Billing visibility.** Billing summaries, Meta billing activity and invoice downloads.
- **Encrypted credentials.** Provider tokens are stored AES-256-GCM encrypted in MongoDB.

---

## Architecture

[![Architecture diagram of pratikdevelop/adsyntra](https://gitdiagram.com/pratikdevelop/adsyntra/diagram.png)](https://gitdiagram.com/pratikdevelop/adsyntra?utm_source=readme&utm_medium=picture)

Key design points:

- **Identity** is managed by Clerk. The API verifies the Clerk session on every protected route; MongoDB stores application data and per-user preferences, not credentials.
- **The API is the only component that talks to Google Ads and Meta.** The frontend never receives provider tokens.
- **The Capability Registry** (`api/src/campaign-capabilities/`) is read-only reference data plus server-side enforcement, so UI state can never grant more than the backend allows.
- **Provider services are separated** (`googleadsAPI/`, `metaadsAPI/`) and the unified `campaigns` collection embeds provider-specific sub-documents.
- **Website research** (AI Campaign Setup) performs bounded, read-only public fetches with DNS validation, IPv4 connection pinning, robots.txt compliance and no JavaScript execution.

---

## Tech stack

| Layer | Technology |
|---|---|
| API runtime | Node.js, TypeScript (ESM, `NodeNext`), Express 5 |
| API libraries | Mongoose, `@clerk/express`, `helmet`, `express-rate-limit`, `multer`, `sharp`, `googleapis`, `google-auth-library`, `openai` SDK (Groq-compatible), `@google/genai` |
| Database | MongoDB |
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Material UI 9 |
| Auth | Clerk |
| Providers | Google Ads API (v26), Meta Graph / Marketing API (v26.0) |
| AI | Groq (text), Gemini (video), Pollinations (images) |
| CI | GitHub Actions |

---

## Repository layout

```text
adsyntra/
├── api/                          Express API
│   ├── src/
│   │   ├── server.ts             App entry: middleware, routes, startup/shutdown
│   │   ├── routes/               HTTP route modules
│   │   ├── services/             Business logic (onboarding, assets, AI creative, billing, OAuth)
│   │   ├── campaign-capabilities/  Capability registry, enforcement and preflight
│   │   ├── campaign-templates/   Template catalog, recommendation and personalization
│   │   ├── ai-campaign-setup/    Blueprint contracts, validation and website research
│   │   ├── googleadsAPI/         Google Ads integration
│   │   ├── metaadsAPI/           Meta Ads integration
│   │   ├── models/               Mongoose models
│   │   ├── config/               Environment, DB and provider configuration
│   │   ├── utils/                Encryption, token and shared helpers
│   │   └── scripts/              Maintenance and diagnostic scripts
│   └── .env.example              API environment template
├── frontend/                     Next.js app
│   └── src/
│       ├── app/                  Routes (dashboard, onboarding, API route handlers)
│       ├── features/             Campaign builder and template picker
│       ├── components/           Shared UI
│       └── lib/                  API clients and helpers
├── docs/                         Specifications, architecture, schemas, provider references
├── images/                       Architecture and UX diagrams
├── learning_API/                 Early prototype retained for reference (not part of the app)
└── .github/workflows/            CI
```

---

## Getting started

### Prerequisites

- **Node.js 24** (the version used in CI). Next.js 16 requires Node.js 20.9 or later.
- **npm**
- **MongoDB** (local instance or MongoDB Atlas)
- A **Clerk** application (publishable key and secret key)
- For provider features: a **Google Cloud** project with an OAuth client and the Google Ads API enabled, and a **Meta** app with a Facebook Login for Business configuration

### 1. Clone and install

```bash
git clone <your-repository-url> adsyntra
cd adsyntra

cd api && npm ci && cd ..
cd frontend && npm ci && cd ..
```

### 2. Configure the API

```bash
cd api
cp .env.example .env
```

Edit `api/.env`. At minimum, the API will not start without `MONGO_URI`, and Clerk-protected routes need the Clerk keys. See the [Configuration reference](#configuration-reference) for every variable.

Generate secrets:

```bash
# TOKEN_ENCRYPTION_KEY — must be a base64-encoded 32-byte key
openssl rand -base64 32

# OAUTH_STATE_SECRET — long random string
openssl rand -hex 32
```

Register these redirect URIs with the providers for local development:

| Provider | Redirect URI |
|---|---|
| Google (customer OAuth) | `http://localhost:5000/api/auth/google/callback` |
| Google (platform operator OAuth) | `http://localhost:5000/api/auth/google/platform/callback` |
| Meta | `http://localhost:5000/api/auth/meta/callback` |

> **Important.** Provider features that are not configured fail at use time, not at startup. Leave Google/Meta/AI variables empty if you only want to run the app locally without those integrations.

### 3. Configure the frontend

Create `frontend/.env.local`:

```dotenv
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
CLERK_SECRET_KEY=

# Browser-visible API base URL. Set BOTH to the same value (see note below).
NEXT_PUBLIC_API_URL=http://localhost:5000
NEXT_PUBLIC_API_BASE_URL=http://localhost:5000

# Server-side (Next.js route handlers) API base URL.
BACKEND_API_URL=http://localhost:5000
```

> **Note.** The frontend currently reads both `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_API_BASE_URL` in different modules. Set both to the same URL; otherwise some pages fall back to `http://localhost:5000` in production.

Never put provider secrets, database credentials or other private keys in `NEXT_PUBLIC_*` variables.

### 4. Run

In two terminals:

```bash
# Terminal 1 — API (http://localhost:5000)
cd api
npm run dev

# Terminal 2 — Frontend (http://localhost:3000)
cd frontend
npm run dev
```

### 5. Verify

```bash
curl http://localhost:5000/health
# {"status":"ok"}
```

Open <http://localhost:3000>, sign in through Clerk and complete onboarding.

---

## Configuration reference

All API variables are read from `api/.env`. See [`api/.env.example`](./api/.env.example) for a template.

### Core (API)

| Variable | Required | Default | Description |
|---|---|---|---|
| `MONGO_URI` | **Yes** | — | MongoDB connection string. The API exits at startup if missing. |
| `MONGODB_DB_NAME` | No | database name in URI, else `ads_management` | Database name. |
| `CLERK_SECRET_KEY` | **Yes** | — | Clerk secret key (read by `@clerk/express`). |
| `CLERK_PUBLISHABLE_KEY` | **Yes** | — | Clerk publishable key. |
| `FRONTEND_URL` | **Yes in production** | `http://localhost:3000` (non-production only) | Frontend origin. Used for CORS and OAuth redirects. |
| `TOKEN_ENCRYPTION_KEY` | **Yes** | — | Base64-encoded 32-byte key for AES-256-GCM encryption of provider tokens. Losing or changing it makes stored tokens unrecoverable. |
| `OAUTH_STATE_SECRET` | **Yes\*** | — | Secret used to sign OAuth state. \*`SESSION_SECRET` is accepted as a legacy fallback. |
| `SESSION_SECRET` | Yes (Meta OAuth) | — | Required by the Meta OAuth configuration. |

### Runtime and hardening (API)

| Variable | Default | Description |
|---|---|---|
| `NODE_ENV` | — | Set to `production` in deployments. In production the API refuses to start without `FRONTEND_URL` or `CORS_ORIGINS`. |
| `PORT` | `5000` | HTTP port. |
| `CORS_ORIGINS` | falls back to `FRONTEND_URL` | Comma-separated list of allowed browser origins. |
| `TRUST_PROXY` | `0` | Number of reverse-proxy hops in front of the API. Set it (for example `1`) behind Nginx, Render, Railway or Heroku, or all users share the proxy IP and its rate limit. |
| `JSON_BODY_LIMIT` | `2mb` | Maximum JSON / form body size. File uploads use `multer` and are unaffected. |
| `RATE_LIMIT_API_PER_MIN` | `300` | Per-IP requests per minute for `/api`. |
| `RATE_LIMIT_AUTH_PER_MIN` | `30` | Per-IP requests per minute for `/api/auth`. |
| `RATE_LIMIT_AI_PER_MIN` | `15` | Per-IP requests per minute for `/api/ai-creative`. |
| `ASSET_STORAGE_DIR` | `data/assets` (relative to the API working directory) | Directory for uploaded media. `.env.example` sets `storage/assets`. Use an absolute path on a persistent volume in deployments, and keep the directory out of version control. |

### Google Ads

| Variable | Description |
|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Google OAuth client for customer account connection. |
| `GOOGLE_ADS_API_VERSION` | Google Ads API version (example: `v26`). |
| `GOOGLE_ADS_API_ACCESS_LEVEL` | Confirmed API access level: `EXPLORER`, `BASIC` or `STANDARD`. The code defaults to `EXPLORER` and **blocks account creation/linking methods** unless `BASIC` or `STANDARD` is confirmed. |
| Google Ads API access | Managed by the Google Cloud project that owns the OAuth client; no developer-token variable is used. |
| `GOOGLE_ADS_CUSTOMER_ID` | Default customer ID for server-side helpers. Hyphens are stripped. |
| `GOOGLE_ADS_LOGIN_CUSTOMER_ID` | Optional manager (MCC) login customer ID sent as `login-customer-id`. |

**Platform operator / MCC provisioning** (separate OAuth; keep disabled until Cloud project API access and MCC access are verified):

| Variable | Description |
|---|---|
| `GOOGLE_ADS_PLATFORM_PROVISIONING_ENABLED` | `false` by default. Enables platform-operator provisioning. |
| `GOOGLE_ADS_PLATFORM_MCC_CUSTOMER_ID` | Platform MCC customer ID. |
| `GOOGLE_ADS_PLATFORM_CLIENT_ID`, `GOOGLE_ADS_PLATFORM_CLIENT_SECRET`, `GOOGLE_ADS_PLATFORM_REDIRECT_URI` | OAuth client for the platform credential. May share the customer OAuth client, but the callback URI must also be registered. |
| `GOOGLE_ADS_PLATFORM_OPERATOR_CLERK_USER_IDS` | Comma-separated Clerk user IDs allowed to authorize and validate the platform credential. |

The platform refresh token is stored AES-256-GCM encrypted in MongoDB. **Never put it in `.env`.**

### Meta Ads

| Variable | Description |
|---|---|
| `META_APP_ID`, `META_APP_SECRET` | Meta app credentials. |
| `META_LOGIN_CONFIG_ID` | Facebook Login for Business configuration ID. |
| `META_REDIRECT_URI` | OAuth callback (must match the Meta app configuration). |
| `META_GRAPH_API_VERSION` | Graph API version (example: `v26.0`). `META_ADS_API_VERSION` is accepted as a legacy fallback. |
| `META_BUSINESS_CREATION_ENABLED` | Fail-closed flag for business-portfolio creation. Off unless exactly `true`. |
| `META_AD_ACCOUNT_CREATION_ENABLED` | Fail-closed flag for ad-account creation. Off unless exactly `true`. |
| `META_CATALOG_LIVE_CREATION_ENABLED` | Enables **live** Catalog / Dynamic Product Ad creation when exactly `true`. **Set to `false` unless you are deliberately running a controlled live test.** |

> **Warning.** `api/.env.example` currently ships `META_CATALOG_LIVE_CREATION_ENABLED=true`. Change it to `false` in any shared or production environment.

### AI providers

| Variable | Description |
|---|---|
| `GROQ_API_KEY`, `GROQ_TEXT_MODEL`, `GROQ_BASE_URL`, `AI_TEXT_MODEL` | Text model provider, default model and optional model override used by the shared AI Gateway. |
| `GEMINI_API_KEY` | Gemini, used by AI video creation. |
| `IMAGE_PROVIDER`, `POLLINATIONS_BASE_URL`, `POLLINATIONS_MODEL`, `POLLINATIONS_REFERENCE_IMAGE_MODEL`, `POLLINATIONS_API_KEY` | Image generation provider settings. Reference-image requests use an image-input model; text-only requests keep the configured base model. |

**Shared text-AI task quotas** (UTC day; defaults are enforced in the task registry):

| Variable | Default requests per user/day |
|---|---:|
| `AI_GLOBAL_DAILY_LIMIT` | 100 across registered text-AI tasks |
| `CAMPAIGN_INSIGHTS_AI_DAILY_LIMIT` | 30 |
| `AI_CAMPAIGN_DRAFT_DAILY_LIMIT` | 10 |
| `AI_CAMPAIGN_REFINEMENT_DAILY_LIMIT` | 40 |
| `AI_CREATIVE_COPY_DAILY_LIMIT` | 30 |
| `AI_TEMPLATE_RANKING_DAILY_LIMIT` | 30 |
| `AI_PERSONALIZATION_DAILY_LIMIT` | 30 |
| `AI_KEYWORD_ASSISTANCE_DAILY_LIMIT` | 60 |

The gateway also enforces per-user, per-task burst limits, validates each task's registered output fields, permits at most one structured-output repair attempt, and uses a short-lived user-scoped cache only for template ranking. Provider/model, prompt and schema versions, request outcomes, retries, latency and token usage are logged with a hashed user identifier; prompts, secrets and advertiser text are not included in gateway telemetry.

Optional cost estimation uses `AI_INPUT_COST_PER_MILLION_TOKENS_USD` and `AI_OUTPUT_COST_PER_MILLION_TOKENS_USD`. Set these only to verified rates for the configured model. When the rates or provider token usage are unavailable, estimated cost is recorded as unknown rather than guessed.

> **Deployment limitation:** gateway quotas, burst windows, ranking cache, circuit breaker and the usage ledger currently use in-process memory. They are bounded and suitable only for a single API instance; a multi-instance deployment needs a shared atomic quota/cache/telemetry store. Restarting the API clears these in-memory records. This shared-store adapter remains open work; do not treat current limits as globally consistent across multiple instances.

AI calls have bounded timeouts and deterministic/manual fallbacks. A failed or timed-out AI call must never block the manual or template workflow. Image and video generation remain provider-specific media-generation paths outside the shared text-AI task registry. See [AI data governance and retention](docs/ai-data-governance.md) for task input categories, prohibited data, evidence provenance, cache/telemetry retention and deployment limitations.

### Optional and diagnostic

| Variable | Description |
|---|---|
| `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET`, `YOUTUBE_REDIRECT_URI`, `YOUTUBE_REFRESH_TOKEN` | Optional YouTube API credentials (configured in `api/src/config/google.ts`). |
| `META_DIAGNOSTIC_USER_ID`, `META_AD_ACCOUNT_ID`, `META_TEST_PAGE_ID`, `META_TEST_POST_URL` | Used only by the diagnostic scripts in `api/src/scripts/`. |
| `CLEANUP_USER_ID` | Used only by the stale-campaign cleanup script. |

### Frontend

| Variable | Required | Description |
|---|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Yes | Clerk publishable key. |
| `CLERK_SECRET_KEY` | Yes | Clerk secret key (server-side). |
| `NEXT_PUBLIC_API_URL` | Yes | API base URL used by browser code. |
| `NEXT_PUBLIC_API_BASE_URL` | Yes | Same value as above (used by other modules). |
| `BACKEND_API_URL` | Yes | API base URL used by Next.js route handlers. |
| `NEXT_PUBLIC_META_CATALOG_LIVE_CREATION_ENABLED` | No | Mirrors the API flag to enable the Catalog live-test UI. Keep `false` outside controlled tests. |

---

## API overview

All routes below require a valid Clerk session, with two exceptions: the unauthenticated liveness routes, and the provider **OAuth callbacks** (`/api/auth/google/callback`, `/api/auth/meta/callback`, `/api/auth/google/platform/callback`). Callbacks are reached through a provider redirect without an application session. They require both a single-use, HMAC-signed `state` value and a matching short-lived, HttpOnly browser-binding cookie created by the authenticated OAuth-start request. OAuth-start requests use credentialed CORS from configured frontend origins so the callback can verify the initiating browser. Google Ads reconnects also require a newly issued refresh token and a returned Google Ads scope; an older refresh token is never paired with a new access token from an unverified identity. Error responses are JSON (`{ "message": ... }`).

| Prefix | Purpose |
|---|---|
| `GET /` , `GET /health` | Unauthenticated liveness checks. `/health` reports process health only; it does **not** verify the database connection. |
| `/api/connections` | Current user's provider connections and selected accounts. |
| `/api/auth` | Google and Meta OAuth start/callback and account listing. |
| `/api/auth/google/platform` | Platform-operator Google OAuth, status and validation. |
| `/api/auth/google-assets`, `/api/auth/meta-assets` | Provider asset and access readiness; Meta ad-account claim. |
| `/api/onboarding` | Business profile, onboarding runs, creation eligibility and provisioning operations (create, confirm, execute, reconcile, retry, cancel). |
| `/api/campaign-capabilities` | Capability registry and preflight. |
| `/api/campaign-templates` | Template catalog and saved business context. |
| `/api/campaigns` | Create, list, rename, status change and provider lookups (audiences, conversion actions, locations, languages, Merchant/Hotel Center links, Meta pages and billing events). |
| `/api/ads` | Ad groups, asset groups, ad sets and ads for both providers. |
| `/api/assets` | Asset Library listing and review. |
| `/api/ai-creative` | AI creative generation. |
| `/api/audiences` | Google user lists / reusable audiences; Meta website custom audiences. |
| `/api/conversions` | Google conversion actions; Meta pixel verification and custom conversions. |
| `/api/billing` | Billing summaries, Meta billing activity, invoice downloads. |
| `/api/overview` | Dashboard overview data. |
| `/api/user-settings` | User preferences. |

Global behaviour: `helmet` security headers, strict CORS allow-list, per-IP rate limiting (see [Configuration reference](#configuration-reference)), JSON body size limit, a 404 handler, and a global error handler that never leaks internal errors on 5xx.

---

## Security model

- **Authentication.** Every `/api` router is guarded by Clerk, except the provider OAuth callbacks, which are validated through single-use, HMAC-signed state. Frontend checks are never authorization; the API validates every request.
- **Encrypted credentials.** Provider OAuth tokens and the platform refresh token are stored with AES-256-GCM using `TOKEN_ENCRYPTION_KEY`. OAuth state is HMAC-SHA256 signed, compared in constant time and consumed once.
- **Fail-closed provider operations.** Business-portfolio creation, ad-account creation, platform provisioning and Catalog live creation are all off unless explicitly enabled.
- **Paused by default.** New Meta Campaign / Ad Set / Ad resources are created `PAUSED`; live execution requires explicit confirmation.
- **Website content is untrusted.** Website research is read-only, bounded, robots.txt-aware, validates DNS and pins the resolved public IPv4 address, limits redirects to the same host, and does not execute JavaScript or access authenticated content. IPv6-only sites are not supported. **Application-level URL checks are not a substitute for network isolation. Enforce outbound egress restrictions in production.**
- **CORS and headers.** Strict origin allow-list (the API refuses to start in production without one), `helmet` defaults, and `x-powered-by` disabled.
- **Rate limiting.** Per-IP limits on all `/api` routes, tighter limits on `/api/auth` and `/api/ai-creative`. Limits use in-memory storage, so they are **per instance**; use a shared store if you run multiple instances.
- **Secrets hygiene.** Never commit `.env` files, tokens or uploaded media. Never expose secrets through `NEXT_PUBLIC_*` variables.

To report a security issue, contact the maintainers privately rather than opening a public issue.

---

## Production checklist

Complete these before exposing the application to real users:

**Configuration**
- [ ] `NODE_ENV=production` for the API, with `FRONTEND_URL` and/or `CORS_ORIGINS` set to your exact frontend origin(s).
- [ ] `TRUST_PROXY` set to the correct number of proxy hops.
- [ ] Strong, unique `TOKEN_ENCRYPTION_KEY` (base64, 32 bytes) and `OAUTH_STATE_SECRET`, stored in a secret manager and backed up. Losing the encryption key makes stored provider tokens unrecoverable.
- [ ] `META_CATALOG_LIVE_CREATION_ENABLED`, `META_BUSINESS_CREATION_ENABLED`, `META_AD_ACCOUNT_CREATION_ENABLED` and `GOOGLE_ADS_PLATFORM_PROVISIONING_ENABLED` are `false` unless each has been deliberately approved and tested.
- [ ] Frontend: `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_API_BASE_URL` and `BACKEND_API_URL` all point at the production API.
- [ ] Production Clerk instance and production OAuth redirect URIs registered with Google and Meta.

**Provider readiness**
- [ ] Google: OAuth consent screen / brand verification complete; the confirmed Google Ads API access level matches `GOOGLE_ADS_API_ACCESS_LEVEL`.
- [ ] Meta: app in Live mode with required permissions approved through App Review and Business Verification where applicable (see `docs/meta-ads/Meta_App_Live_Submission_Manual.pdf`).
- [ ] Provider workflows validated against real accounts (validate-only first), as described in the roadmap's release-validation phase.

**Infrastructure**
- [ ] MongoDB with authentication, network restrictions and automated backups.
- [ ] `ASSET_STORAGE_DIR` on a persistent, backed-up volume (assets are stored on local disk, not in MongoDB). Plan a move to object storage before running more than one API instance.
- [ ] Outbound egress restrictions on the API host (required for safe website research).
- [ ] TLS terminated in front of both apps; the API is reachable only through the proxy.
- [ ] Shared rate-limit store if running multiple API instances.
- [ ] A readiness probe that checks MongoDB (the built-in `/health` does not), plus log aggregation and alerting.

**Build quality**
- [ ] Resolve the existing full API typecheck/build baseline (reported as non-blocking in CI).
- [ ] Remove `typescript.ignoreBuildErrors` from `frontend/next.config.ts` once frontend type errors are resolved, so type errors fail the build.

---

## Development

### API scripts (`api/`)

```bash
npm run dev            # nodemon + tsx, hot reload
npm run build          # compile TypeScript to dist/
npm start              # run compiled server (node dist/server.js)
npm run typecheck      # tsc --noEmit
```

Focused test suites (Node's built-in test runner via `tsx`):

```bash
npm run test:capabilities
npm run test:campaign-templates
npm run test:campaign-template-backlog
npm run test:ai-campaign-setup
npm run test:onboarding-provider-access
npm run test:asset-model
npm run test:meta-creative
npm run check:campaign-template-types
```

### Frontend scripts (`frontend/`)

```bash
npm run dev            # Next.js dev server
npm run build          # production build
npm start              # run the production build
npm run lint           # ESLint
npm run test:campaign-template-backlog
npm run check:campaign-template-types
```

### Maintenance scripts

Located in `api/src/scripts/`. Run them with `npx tsx`. The stale-campaign cleanup script is **dry-run by default** and only applies changes with `--execute`:

```bash
cd api
CLEANUP_USER_ID=<clerk-user-id> npx tsx src/scripts/cleanup-stale-campaigns.ts
CLEANUP_USER_ID=<clerk-user-id> npx tsx src/scripts/cleanup-stale-campaigns.ts --execute
```

### Conventions

- Keep provider logic inside `googleadsAPI/` and `metaadsAPI/`. Add new campaign capabilities to the Capability Registry first.
- Preserve working behaviour; prefer incremental changes over broad rewrites.
- Do not describe prepared or integrated code as provider-verified until it has been verified against a real provider account.

---

## Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| API exits with `MONGO_URI is missing` | Set `MONGO_URI` in `api/.env`. |
| API exits with `Set FRONTEND_URL or CORS_ORIGINS...` | Production mode requires an explicit origin allow-list. |
| Browser shows CORS errors | The frontend origin is not in `CORS_ORIGINS` / `FRONTEND_URL` (no trailing slash). |
| `TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key` | Generate it with `openssl rand -base64 32`. |
| `OAUTH_STATE_SECRET must be configured` | Set `OAUTH_STATE_SECRET` (or legacy `SESSION_SECRET`). |
| `401` responses from the API | Clerk keys missing or mismatched between frontend and API (development vs. production instance). |
| `429 Too many requests` for many users at once | The API is behind a proxy and `TRUST_PROXY` is not set, so everyone shares one IP. |
| Pages call `localhost:5000` in production | `NEXT_PUBLIC_API_URL` and/or `NEXT_PUBLIC_API_BASE_URL` not set at build time. `NEXT_PUBLIC_*` values are inlined during `next build`. |
| Google account creation/linking is blocked | `GOOGLE_ADS_API_ACCESS_LEVEL` is `EXPLORER` (the default). Set `BASIC` or `STANDARD` only after confirming that access level in Google Ads API Overview. |
| Meta resource creation is rejected | The selected format/objective is preview-only, or a required prerequisite (Page, Pixel, Instant Form, HTTPS URL) failed the live gate. Check the capability registry response. |
| Validate-only returned success but nothing appears in the provider | Expected. Validate-only creates no provider resources (`providerCampaignId` is `null`). |

---

## Documentation

Start at the documentation hub: [`docs/README.md`](./docs/README.md).

| Topic | Document |
|---|---|
| Roadmap and current status | [`docs/unified-ads-platform/plan.md`](./docs/unified-ads-platform/plan.md) |
| Business onboarding spec | [`docs/unified-ads-platform/UNIFIED_BUSINESS_ONBOARDING_IMPLEMENTATION_SPEC.md`](./docs/unified-ads-platform/UNIFIED_BUSINESS_ONBOARDING_IMPLEMENTATION_SPEC.md) |
| Provider account provisioning | [`docs/unified-ads-platform/unified-provider-account-provisioning-architecture.md`](./docs/unified-ads-platform/unified-provider-account-provisioning-architecture.md) |
| AI Campaign Setup architecture | [`docs/unified-ads-platform/AI_POWERED_CAMPAIGN_SETUP_ARCHITECTURE.md`](./docs/unified-ads-platform/AI_POWERED_CAMPAIGN_SETUP_ARCHITECTURE.md) |
| Capability registry | [`docs/unified-ads-platform/CAMPAIGN_CAPABILITY_REGISTRY_IMPLEMENTATION.md`](./docs/unified-ads-platform/CAMPAIGN_CAPABILITY_REGISTRY_IMPLEMENTATION.md) |
| Campaign persistence and data model | [`CAMPAIGN_PERSISTENCE.md`](./docs/unified-ads-platform/CAMPAIGN_PERSISTENCE.md), [`ads-platform-database-erd.md`](./docs/unified-ads-platform/ads-platform-database-erd.md) |
| Provider API mapping (v26) | [`docs/unified-ads-platform/provider-api-mapping.v26-review.md`](./docs/unified-ads-platform/provider-api-mapping.v26-review.md) |
| Frontend | [`frontend/README.md`](./frontend/README.md), [`frontend/CAMPAIGN_ROUTES.md`](./frontend/CAMPAIGN_ROUTES.md) |

> `api/README.md` and `learning_API/` describe the original Google Ads learning prototype and are kept for reference only. They do not reflect the current application.

---

## Roadmap

The product direction is a **provenance-first advertising workspace**: users state intent, the system gathers evidence and asks for missing information, AI proposes structured drafts, deterministic rules validate them, and users keep control of every consequential action.

Near-term focus (see [`plan.md`](./docs/unified-ads-platform/plan.md) for detail and order):

- Complete the AI Campaign Setup flow: intake, evidence-backed blueprint, capability-resolved review and paused creation, reusing the existing campaign builder.
- Google Demand Gen as the forward-looking visual campaign workflow; Search for Travel replacing legacy Hotel creation.
- Broaden guarded Meta creative formats (video, carousel, messaging, app promotion, catalog) after provider verification.
- Conversion-tracking readiness, then evidence-based performance insights and optimization recommendations.
- Consolidated release validation across provider accounts.

Out of MVP scope: multi-workspace and agency tenancy, LinkedIn Ads and TikTok Ads.

Safety rules that apply to all AI features: AI suggests and the user confirms; AI never invents budgets, bids, prices, offers or geographic targeting; AI-created campaigns remain `PAUSED`; provider IDs only come from provider responses; AI failure falls back to the manual or template workflow; nothing is published or activated without explicit user confirmation.

---

## Contributing

1. Create a feature branch from `main`.
2. Keep changes focused and consistent with existing structure; update the relevant document in `docs/` when behaviour changes.
3. Run the relevant test and typecheck scripts for the area you changed.
4. Open a pull request. CI must pass.

Do not commit secrets, `.env` files, uploaded media or generated build output.

---

## License

No `LICENSE` file is currently present in this repository, so all rights are reserved by the owner until one is added. (`api/package.json` declares `ISC`; reconcile this with the intended license before distributing the code.)
